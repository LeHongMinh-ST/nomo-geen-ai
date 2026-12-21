import { Inject, Injectable, Optional } from '@nestjs/common';
import type {
  KnowledgeItem,
  KnowledgeKind,
  KnowledgeStatus,
} from '@prisma/client';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import {
  assertCanApprove,
  assertSources,
  type KnowledgeScope,
} from '../domain/knowledge.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import { KnowledgeIngestionService } from './knowledge-ingestion.service.js';
import { UnansweredQuestionService } from './unanswered-question.service.js';

export interface CreateKnowledgeItemDto {
  externalId?: string | null;
  kind: KnowledgeKind;
  title: string;
  summary: string;
  content: unknown[];
  scope: KnowledgeScope;
  sources: unknown[];
  validFrom?: string;
  validTo?: string;
}

export interface UpdateKnowledgeItemDto {
  kind?: KnowledgeKind;
  title?: string;
  summary?: string;
  content?: unknown[];
  scope?: KnowledgeScope;
  sources?: unknown[];
  validFrom?: string | null;
  validTo?: string | null;
}

@Injectable()
export class KnowledgeService {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
    private readonly unanswered: UnansweredQuestionService,
    @Optional()
    private readonly ingestion?: KnowledgeIngestionService,
  ) {}

  async createItem(
    authorId: string,
    input: CreateKnowledgeItemDto,
  ): Promise<KnowledgeItem> {
    const sources = assertSources(input.sources);
    if (!input.title.trim() || !input.summary.trim()) {
      throw badRequest(
        'INVALID_KNOWLEDGE_CONTENT',
        'Tiêu đề và tóm tắt tri thức không được rỗng.',
      );
    }
    return this.repo.createItem({
      externalId: input.externalId?.trim() || null,
      kind: input.kind,
      title: input.title.trim(),
      summary: input.summary.trim(),
      content: input.content,
      scope: input.scope,
      sources,
      authorId,
      validFrom: input.validFrom ? new Date(input.validFrom) : null,
      validTo: input.validTo ? new Date(input.validTo) : null,
    });
  }

  async updateItem(
    authorId: string,
    id: string,
    patch: UpdateKnowledgeItemDto,
  ): Promise<KnowledgeItem> {
    const existing = await this.repo.findItemById(id);
    if (!existing) {
      throw notFound('KNOWLEDGE_NOT_FOUND', 'Không tìm thấy tri thức.');
    }
    const sources =
      patch.sources !== undefined ? assertSources(patch.sources) : undefined;
    if (existing.status === 'APPROVED') {
      return this.repo.createItem({
        kind: patch.kind ?? existing.kind,
        title: patch.title ?? existing.title,
        summary: patch.summary ?? existing.summary,
        content: patch.content ?? existing.content,
        scope: patch.scope ?? existing.scope,
        sources: sources ?? existing.sources,
        authorId,
        version: existing.version + 1,
        validFrom:
          patch.validFrom !== undefined
            ? patch.validFrom
              ? new Date(patch.validFrom)
              : null
            : existing.validFrom,
        validTo:
          patch.validTo !== undefined
            ? patch.validTo
              ? new Date(patch.validTo)
              : null
            : existing.validTo,
        supersedesId: existing.id,
      });
    }
    return this.repo.updateItem(id, {
      ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.summary !== undefined ? { summary: patch.summary.trim() } : {}),
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      ...(patch.scope !== undefined ? { scope: patch.scope } : {}),
      ...(sources !== undefined ? { sources } : {}),
      ...(patch.validFrom !== undefined
        ? { validFrom: patch.validFrom ? new Date(patch.validFrom) : null }
        : {}),
      ...(patch.validTo !== undefined
        ? { validTo: patch.validTo ? new Date(patch.validTo) : null }
        : {}),
    });
  }

  async submitForReview(id: string): Promise<KnowledgeItem> {
    const existing = await this.requireItem(id);
    if (existing.status !== 'DRAFT') {
      throw badRequest(
        'KNOWLEDGE_NOT_DRAFT',
        'Chỉ bản nháp mới có thể gửi duyệt.',
      );
    }
    return this.repo.setItemStatus(id, 'REVIEW');
  }

  async approveItem(
    reviewerId: string,
    id: string,
  ): Promise<{
    item: KnowledgeItem;
    retiredId?: string;
    embedding?: {
      ingested: boolean;
      chunks: number;
      reason?: string;
      chunkerVersion?: string;
    } | null;
  }> {
    const existing = await this.requireItem(id);
    assertCanApprove({
      authorId: existing.authorId,
      reviewerId,
      status: existing.status,
      sources: existing.sources,
    });
    const approved = await this.repo.approveItem(id, reviewerId);
    if (approved.retiredId) {
      await this.ingestion?.deactivateItem(approved.retiredId);
    }
    if (approved.ingestionQueued) {
      return {
        ...approved,
        embedding: { ingested: false, chunks: 0, reason: 'QUEUED' },
      };
    }
    const embedding = this.ingestion
      ? await this.ingestion.ingestApprovedItem(approved.item)
      : null;
    return { ...approved, embedding };
  }

  async retireItem(id: string): Promise<KnowledgeItem> {
    const existing = await this.requireItem(id);
    if (existing.status !== 'APPROVED' && existing.status !== 'REVIEW') {
      throw badRequest(
        'KNOWLEDGE_NOT_RETIRABLE',
        'Chỉ tri thức đã duyệt hoặc đang duyệt mới có thể ngừng hiệu lực.',
      );
    }
    const retired = await this.repo.setItemStatus(id, 'RETIRED');
    await this.ingestion?.deactivateItem(id);
    return retired;
  }

  listItems(status?: KnowledgeStatus): Promise<KnowledgeItem[]> {
    return this.repo.listItems(status);
  }

  async getItem(id: string): Promise<KnowledgeItem> {
    return this.requireItem(id);
  }

  async getApprovedItemById(id: string): Promise<KnowledgeItem | null> {
    const items = await this.repo.findApprovedItemsByIds([id]);
    return items[0] ?? null;
  }

  async recordNoAnswer(input: {
    question: string;
    normalizedQuestion: string;
    context: Record<string, unknown>;
    redactNames?: Array<string | null | undefined>;
  }) {
    return this.unanswered.record(input);
  }

  private async requireItem(id: string): Promise<KnowledgeItem> {
    const item = await this.repo.findItemById(id);
    if (!item) {
      throw notFound('KNOWLEDGE_NOT_FOUND', 'Không tìm thấy tri thức.');
    }
    return item;
  }
}
