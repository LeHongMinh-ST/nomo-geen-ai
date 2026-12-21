import { Injectable } from '@nestjs/common';
import { type EntityDraft, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { redactPii } from '../../../shared/safety/redact.js';
import type {
  CaptureRepository,
  CreateCaptureSessionInput,
} from '../domain/capture.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaCaptureRepository implements CaptureRepository {
  constructor(private readonly prisma: PrismaService) {}

  createSession(input: CreateCaptureSessionInput) {
    return this.prisma.captureSession.create({
      data: {
        id: uuidv7(),
        householdId: input.householdId,
        accountId: input.accountId,
        conversationId: input.conversationId,
        context: json(input.context),
        expiresAt: input.expiresAt,
      },
    });
  }

  findSessionById(id: string) {
    return this.prisma.captureSession.findUnique({ where: { id } });
  }

  findOpenSessionByConversation(conversationId: string) {
    return this.prisma.captureSession.findFirst({
      where: {
        conversationId,
        state: { in: ['COLLECTING', 'CLARIFYING', 'CONFIRMING'] },
      },
      orderBy: { lastActivityAt: 'desc' },
    });
  }

  updateSession(
    id: string,
    data: {
      state?:
        | 'COLLECTING'
        | 'CLARIFYING'
        | 'CONFIRMING'
        | 'COMMITTING'
        | 'DONE'
        | 'FAILED'
        | 'DISCARDED';
      draftVersion?: number;
      discardReason?: string | null;
      lastActivityAt?: Date;
      expiresAt?: Date;
      providerVersions?: Record<string, unknown>;
    },
  ) {
    const { providerVersions, ...rest } = data;
    return this.prisma.captureSession.update({
      where: { id },
      data: {
        ...rest,
        ...(providerVersions !== undefined
          ? { providerVersions: json(providerVersions) }
          : {}),
      },
    });
  }

  listTurns(sessionId: string) {
    return this.prisma.captureTurn.findMany({
      where: { sessionId },
      orderBy: { turnIndex: 'asc' },
    });
  }

  findTurnByClientTurnId(sessionId: string, clientTurnId: string) {
    return this.prisma.captureTurn.findUnique({
      where: { sessionId_clientTurnId: { sessionId, clientTurnId } },
    });
  }

  addTurn(input: {
    sessionId: string;
    clientTurnId?: string;
    turnIndex: number;
    role: 'USER' | 'ASSISTANT' | 'SYSTEM';
    modality: 'TEXT' | 'VOICE' | 'CHIP' | 'SYSTEM';
    transcript?: string;
    normalizedText?: string;
    extractedSlots?: unknown;
    assistantQuestion?: string;
    redactNames?: Array<string | null | undefined>;
  }) {
    const options = { names: input.redactNames };
    return this.prisma.captureTurn.create({
      data: {
        id: uuidv7(),
        sessionId: input.sessionId,
        clientTurnId: input.clientTurnId,
        turnIndex: input.turnIndex,
        role: input.role,
        modality: input.modality,
        transcript:
          input.transcript !== undefined
            ? redactPii(input.transcript, options)
            : undefined,
        normalizedText:
          input.normalizedText !== undefined
            ? redactPii(input.normalizedText, options)
            : undefined,
        extractedSlots:
          input.extractedSlots !== undefined
            ? json(input.extractedSlots)
            : undefined,
        assistantQuestion:
          input.assistantQuestion !== undefined
            ? redactPii(input.assistantQuestion, options)
            : undefined,
      },
    });
  }

  listDrafts(sessionId: string) {
    return this.prisma.entityDraft.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async replaceDrafts(
    sessionId: string,
    drafts: Array<{
      operation: 'CREATE' | 'UPDATE';
      entityType: 'SITE' | 'PRODUCTION_UNIT' | 'EVENT_LOG' | 'FARM_PROFILE';
      targetId?: string | null;
      baseVersion?: number | null;
      payload: Record<string, unknown>;
      fieldProvenance: unknown[];
      missingRequired: string[];
      missingRecommended: string[];
      warnings: string[];
      status:
        | 'DRAFT'
        | 'AWAITING_CONFIRM'
        | 'COMMITTED'
        | 'DISCARDED'
        | 'EXPIRED';
    }>,
  ): Promise<EntityDraft[]> {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.captureSession.findUniqueOrThrow({
        where: { id: sessionId },
      });
      await tx.entityDraft.deleteMany({ where: { sessionId } });
      const created: EntityDraft[] = [];
      for (const draft of drafts) {
        created.push(
          await tx.entityDraft.create({
            data: {
              id: uuidv7(),
              sessionId,
              householdId: session.householdId,
              accountId: session.accountId,
              operation: draft.operation,
              entityType: draft.entityType,
              targetId: draft.targetId ?? null,
              baseVersion: draft.baseVersion ?? null,
              payload: json(draft.payload),
              fieldProvenance: json(draft.fieldProvenance),
              missingRequired: json(draft.missingRequired),
              missingRecommended: json(draft.missingRecommended),
              warnings: json(draft.warnings),
              status: draft.status,
            },
          }),
        );
      }
      return created;
    });
  }

  updateDraft(
    id: string,
    data: {
      targetId?: string | null;
      baseVersion?: number | null;
      payload?: Record<string, unknown>;
      fieldProvenance?: unknown[];
      missingRequired?: string[];
      missingRecommended?: string[];
      warnings?: string[];
      status?:
        | 'DRAFT'
        | 'AWAITING_CONFIRM'
        | 'COMMITTED'
        | 'DISCARDED'
        | 'EXPIRED';
    },
  ) {
    return this.prisma.entityDraft.update({
      where: { id },
      data: {
        ...(data.targetId !== undefined ? { targetId: data.targetId } : {}),
        ...(data.baseVersion !== undefined
          ? { baseVersion: data.baseVersion }
          : {}),
        ...(data.payload !== undefined ? { payload: json(data.payload) } : {}),
        ...(data.fieldProvenance !== undefined
          ? { fieldProvenance: json(data.fieldProvenance) }
          : {}),
        ...(data.missingRequired !== undefined
          ? { missingRequired: json(data.missingRequired) }
          : {}),
        ...(data.missingRecommended !== undefined
          ? { missingRecommended: json(data.missingRecommended) }
          : {}),
        ...(data.warnings !== undefined
          ? { warnings: json(data.warnings) }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      },
    });
  }

  findCommitByKey(idempotencyKey: string) {
    return this.prisma.captureCommit.findUnique({
      where: { idempotencyKey },
    });
  }
}
