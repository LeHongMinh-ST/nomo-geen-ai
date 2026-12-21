import { Injectable, Optional } from '@nestjs/common';
import {
  type KnowledgeItem,
  type KnowledgeStatus,
  type PestDiseaseProfile,
  Prisma,
  type ReferenceEntry,
  type ReferenceKind,
  type StandardsCriteria,
  type UnansweredStatus,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../domain/knowledge.events.js';
import type {
  CreateKnowledgeItemInput,
  CreateProfileInput,
  KnowledgeRepository,
  ProductWithUses,
  UpdateKnowledgeItemInput,
} from '../domain/knowledge.repository.js';
import { DEFAULT_KNOWLEDGE_CHUNKER_POLICY } from '../domain/knowledge-chunker.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaKnowledgeRepository implements KnowledgeRepository {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly outbox?: OutboxService,
  ) {}

  createItem(input: CreateKnowledgeItemInput): Promise<KnowledgeItem> {
    return this.prisma.knowledgeItem.create({
      data: {
        id: uuidv7(),
        externalId: input.externalId ?? null,
        kind: input.kind,
        title: input.title,
        summary: input.summary,
        content: json(input.content),
        scope: json(input.scope),
        sources: json(input.sources),
        status: 'DRAFT',
        version: input.version ?? 1,
        authorId: input.authorId,
        validFrom: input.validFrom ?? null,
        validTo: input.validTo ?? null,
        supersedesId: input.supersedesId ?? null,
      },
    });
  }

  findItemById(id: string): Promise<KnowledgeItem | null> {
    return this.prisma.knowledgeItem.findUnique({ where: { id } });
  }

  findItemByExternalId(externalId: string): Promise<KnowledgeItem | null> {
    return this.prisma.knowledgeItem.findUnique({ where: { externalId } });
  }

  updateItem(
    id: string,
    input: UpdateKnowledgeItemInput,
  ): Promise<KnowledgeItem> {
    return this.prisma.knowledgeItem.update({
      where: { id },
      data: {
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.content !== undefined
          ? { content: json(input.content) }
          : {}),
        ...(input.scope !== undefined ? { scope: json(input.scope) } : {}),
        ...(input.sources !== undefined
          ? { sources: json(input.sources) }
          : {}),
        ...(input.validFrom !== undefined
          ? { validFrom: input.validFrom }
          : {}),
        ...(input.validTo !== undefined ? { validTo: input.validTo } : {}),
      },
    });
  }

  setItemStatus(id: string, status: KnowledgeStatus): Promise<KnowledgeItem> {
    if (status !== 'RETIRED') {
      return this.prisma.knowledgeItem.update({
        where: { id },
        data: { status },
      });
    }
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.knowledgeItem.update({
        where: { id },
        data: { status },
      });
      await tx.knowledgeIngestionState.updateMany({
        where: { knowledgeItemId: id },
        data: { status: 'SKIPPED', lockedUntil: null },
      });
      return item;
    });
  }

  async approveItem(
    id: string,
    reviewerId: string,
  ): Promise<{
    item: KnowledgeItem;
    retiredId?: string;
    ingestionQueued?: boolean;
  }> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.knowledgeItem.findUniqueOrThrow({
        where: { id },
      });
      const item = await tx.knowledgeItem.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedBy: reviewerId,
          approvedAt: new Date(),
        },
      });
      let retiredId: string | undefined;
      if (current.supersedesId) {
        await tx.knowledgeItem.updateMany({
          where: { id: current.supersedesId, status: 'APPROVED' },
          data: { status: 'RETIRED' },
        });
        await tx.knowledgeIngestionState.updateMany({
          where: { knowledgeItemId: current.supersedesId },
          data: { status: 'SKIPPED', lockedUntil: null },
        });
        retiredId = current.supersedesId;
      }
      await tx.knowledgeIngestionState.upsert({
        where: {
          knowledgeItemId_knowledgeVersion: {
            knowledgeItemId: item.id,
            knowledgeVersion: item.version,
          },
        },
        create: {
          id: uuidv7(),
          knowledgeItemId: item.id,
          knowledgeVersion: item.version,
          status: 'PENDING',
          attempts: 0,
          chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
        },
        update: {
          status: 'PENDING',
          chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
          lastError: null,
          lockedUntil: null,
        },
      });
      if (this.outbox) {
        await this.outbox.add(tx, {
          type: KNOWLEDGE_INGESTION_EVENT,
          aggregateId: item.id,
          payload: {
            knowledgeItemId: item.id,
            knowledgeVersion: item.version,
          },
        });
      }
      return { item, retiredId, ingestionQueued: Boolean(this.outbox) };
    });
  }

  listItems(status?: KnowledgeStatus): Promise<KnowledgeItem[]> {
    return this.prisma.knowledgeItem.findMany({
      where: status ? { status } : undefined,
      orderBy: { updatedAt: 'desc' },
    });
  }

  findApprovedItems(): Promise<KnowledgeItem[]> {
    return this.prisma.knowledgeItem.findMany({
      where: { status: 'APPROVED' },
    });
  }

  findApprovedItemsByIds(ids: string[]): Promise<KnowledgeItem[]> {
    return this.prisma.knowledgeItem.findMany({
      where: { id: { in: ids }, status: 'APPROVED' },
    });
  }

  createProfile(input: CreateProfileInput): Promise<PestDiseaseProfile> {
    return this.prisma.pestDiseaseProfile.create({
      data: {
        id: uuidv7(),
        knowledgeItemId: input.knowledgeItemId ?? null,
        knowledgeVersion: input.knowledgeVersion ?? null,
        domain: input.domain ?? 'CROP',
        speciesIds: json(input.speciesIds),
        commonName: input.commonName,
        scientificName: input.scientificName ?? null,
        symptomTags: json(input.symptomTags),
        severity: input.severity,
        spreadRisk: input.spreadRisk,
        ipmSteps: json(input.ipmSteps),
        sources: json(input.sources),
        scope: json(input.scope),
        status: 'DRAFT',
        version: 1,
        authorId: input.authorId,
      },
    });
  }

  findProfileById(id: string): Promise<PestDiseaseProfile | null> {
    return this.prisma.pestDiseaseProfile.findUnique({ where: { id } });
  }

  approveProfile(id: string, reviewerId: string): Promise<PestDiseaseProfile> {
    return this.prisma.pestDiseaseProfile.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedBy: reviewerId,
        approvedAt: new Date(),
      },
    });
  }

  listProfiles(status?: KnowledgeStatus): Promise<PestDiseaseProfile[]> {
    return this.prisma.pestDiseaseProfile.findMany({
      where: status ? { status } : undefined,
      orderBy: { updatedAt: 'desc' },
    });
  }

  findApprovedProfiles(): Promise<PestDiseaseProfile[]> {
    return this.prisma.pestDiseaseProfile.findMany({
      where: { status: 'APPROVED' },
    });
  }

  listReferenceEntries(
    kind?: ReferenceKind,
    activeOnly = true,
  ): Promise<ReferenceEntry[]> {
    return this.prisma.referenceEntry.findMany({
      where: {
        ...(kind ? { kind } : {}),
        ...(activeOnly ? { status: 'ACTIVE' } : {}),
      },
      orderBy: { name: 'asc' },
    });
  }

  upsertReferenceEntry(input: {
    kind: ReferenceKind;
    code?: string | null;
    name: string;
    normalizedName: string;
    parentCode?: string | null;
    aliases: string[];
    isGeneric: boolean;
    metadata?: unknown;
  }): Promise<ReferenceEntry> {
    if (input.code) {
      return this.prisma.referenceEntry.upsert({
        where: { code: input.code },
        create: {
          id: uuidv7(),
          kind: input.kind,
          code: input.code,
          name: input.name,
          normalizedName: input.normalizedName,
          parentCode: input.parentCode ?? null,
          aliases: json(input.aliases),
          isGeneric: input.isGeneric,
          metadata: input.metadata ? json(input.metadata) : undefined,
        },
        update: {
          kind: input.kind,
          name: input.name,
          normalizedName: input.normalizedName,
          parentCode: input.parentCode ?? null,
          aliases: json(input.aliases),
          isGeneric: input.isGeneric,
          metadata: input.metadata ? json(input.metadata) : undefined,
          status: 'ACTIVE',
        },
      });
    }
    return this.prisma.referenceEntry.create({
      data: {
        id: uuidv7(),
        kind: input.kind,
        name: input.name,
        normalizedName: input.normalizedName,
        parentCode: input.parentCode ?? null,
        aliases: json(input.aliases),
        isGeneric: input.isGeneric,
        metadata: input.metadata ? json(input.metadata) : undefined,
      },
    });
  }

  async deleteReferenceEntriesByCodes(codes: string[]): Promise<number> {
    if (codes.length === 0) return 0;
    const result = await this.prisma.referenceEntry.deleteMany({
      where: { code: { in: codes } },
    });
    return result.count;
  }

  countReferenceEntries(): Promise<number> {
    return this.prisma.referenceEntry.count();
  }

  findUnansweredByNormalized(normalizedQuestion: string) {
    return this.prisma.unansweredQuestion.findFirst({
      where: { normalizedQuestion, status: { not: 'RESOLVED' } },
      orderBy: { createdAt: 'desc' },
    });
  }

  createUnanswered(input: {
    question: string;
    normalizedQuestion: string;
    context: unknown;
  }) {
    return this.prisma.unansweredQuestion.create({
      data: {
        id: uuidv7(),
        question: input.question,
        normalizedQuestion: input.normalizedQuestion.slice(0, 400),
        context: json(input.context),
      },
    });
  }

  incrementUnanswered(id: string) {
    return this.prisma.unansweredQuestion.update({
      where: { id },
      data: { frequency: { increment: 1 } },
    });
  }

  listUnanswered(status?: UnansweredStatus) {
    return this.prisma.unansweredQuestion.findMany({
      where: status ? { status } : undefined,
      orderBy: [{ frequency: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  updateUnanswered(
    id: string,
    input: { status?: UnansweredStatus; assignedTo?: string | null },
  ) {
    return this.prisma.unansweredQuestion.update({
      where: { id },
      data: {
        ...(input.status ? { status: input.status } : {}),
        ...(input.assignedTo !== undefined
          ? { assignedTo: input.assignedTo }
          : {}),
      },
    });
  }

  findUnansweredById(id: string) {
    return this.prisma.unansweredQuestion.findUnique({ where: { id } });
  }

  findProductByKey(
    productKey: string,
    version?: number,
  ): Promise<ProductWithUses | null> {
    return this.prisma.product.findFirst({
      where: {
        productKey,
        ...(version !== undefined ? { version } : {}),
      },
      include: { targetUses: true },
      orderBy: { version: 'desc' },
    });
  }

  listApprovedProducts() {
    return this.prisma.product.findMany({
      where: { status: 'APPROVED' },
      include: { targetUses: true },
      orderBy: [{ productKey: 'asc' }, { version: 'desc' }],
    });
  }

  findProductById(id: string): Promise<ProductWithUses | null> {
    return this.prisma.product.findUnique({
      where: { id },
      include: { targetUses: true },
    });
  }

  findStandardsCriteria(
    key: string,
    version?: number,
  ): Promise<StandardsCriteria | null> {
    if (version !== undefined) {
      return this.prisma.standardsCriteria.findUnique({
        where: { key_version: { key, version } },
      });
    }
    return this.prisma.standardsCriteria
      .findFirst({
        where: { key, status: 'APPROVED' },
        orderBy: { version: 'desc' },
      })
      .then(async (approved) => {
        if (approved) return approved;
        return this.prisma.standardsCriteria.findFirst({
          where: { key },
          orderBy: { version: 'desc' },
        });
      });
  }
}
