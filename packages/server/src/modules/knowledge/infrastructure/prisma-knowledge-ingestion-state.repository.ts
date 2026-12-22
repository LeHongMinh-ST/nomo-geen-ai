import { Injectable } from '@nestjs/common';
import type { KnowledgeIngestionState, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { parseEmbeddingDescriptor } from '../../../shared/vector/embedding.types.js';
import type {
  ClaimIngestionInput,
  ClaimIngestionResult,
  CompleteIngestionInput,
  KnowledgeIngestionStateRepository,
  KnowledgeIngestionStateSnapshot,
  KnowledgeIngestionStatus,
} from '../domain/knowledge-ingestion-state.js';

const LOCKED_STATUSES: KnowledgeIngestionStatus[] = [
  'PENDING',
  'FAILED',
  'SKIPPED',
  'INGESTING',
];

@Injectable()
export class PrismaKnowledgeIngestionStateRepository
  implements KnowledgeIngestionStateRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async ensure(input: {
    knowledgeItemId: string;
    knowledgeVersion: number;
    chunkerVersion?: string;
  }): Promise<void> {
    await this.prisma.knowledgeIngestionState.upsert({
      where: {
        knowledgeItemId_knowledgeVersion: {
          knowledgeItemId: input.knowledgeItemId,
          knowledgeVersion: input.knowledgeVersion,
        },
      },
      create: {
        id: uuidv7(),
        knowledgeItemId: input.knowledgeItemId,
        knowledgeVersion: input.knowledgeVersion,
        status: 'PENDING',
        attempts: 0,
        chunkerVersion: input.chunkerVersion ?? null,
      },
      update: {},
    });
  }

  async claim(input: ClaimIngestionInput): Promise<ClaimIngestionResult> {
    await this.ensure(input);
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + Math.max(1, input.leaseMs));
    const statuses: KnowledgeIngestionStatus[] = input.allowEmbedded
      ? [...LOCKED_STATUSES, 'EMBEDDED']
      : LOCKED_STATUSES;
    const claimed = await this.prisma.knowledgeIngestionState.updateMany({
      where: {
        knowledgeItemId: input.knowledgeItemId,
        knowledgeVersion: input.knowledgeVersion,
        status: { in: statuses },
        OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
      },
      data: {
        status: 'INGESTING',
        chunkerVersion: input.chunkerVersion,
        attempts: { increment: 1 },
        lockedUntil,
      },
    });
    if (claimed.count === 1) return 'CLAIMED';

    const current = await this.find(
      input.knowledgeItemId,
      input.knowledgeVersion,
    );
    if (current?.status === 'EMBEDDED' && !input.allowEmbedded) {
      return 'ALREADY_EMBEDDED';
    }
    return 'LOCKED';
  }

  async complete(input: CompleteIngestionInput): Promise<void> {
    await this.prisma.knowledgeIngestionState.updateMany({
      where: {
        knowledgeItemId: input.knowledgeItemId,
        knowledgeVersion: input.knowledgeVersion,
      },
      data: {
        status: 'EMBEDDED',
        chunkerVersion: input.chunkerVersion,
        embeddingDescriptor:
          input.embeddingDescriptor as unknown as Prisma.InputJsonValue,
        embeddedAt: input.embeddedAt,
        lastError: null,
        lockedUntil: null,
      },
    });
  }

  async fail(input: {
    knowledgeItemId: string;
    knowledgeVersion: number;
    lastError: string;
  }): Promise<void> {
    await this.prisma.knowledgeIngestionState.updateMany({
      where: {
        knowledgeItemId: input.knowledgeItemId,
        knowledgeVersion: input.knowledgeVersion,
      },
      data: {
        status: 'FAILED',
        lastError: input.lastError.slice(0, 1000),
        lockedUntil: null,
      },
    });
  }

  async skip(input: {
    knowledgeItemId: string;
    knowledgeVersion: number;
    chunkerVersion?: string;
  }): Promise<void> {
    await this.prisma.knowledgeIngestionState.updateMany({
      where: {
        knowledgeItemId: input.knowledgeItemId,
        knowledgeVersion: input.knowledgeVersion,
      },
      data: {
        status: 'SKIPPED',
        ...(input.chunkerVersion
          ? { chunkerVersion: input.chunkerVersion }
          : {}),
        lastError: null,
        lockedUntil: null,
      },
    });
  }

  async find(
    knowledgeItemId: string,
    knowledgeVersion: number,
  ): Promise<KnowledgeIngestionStateSnapshot | null> {
    const row = await this.prisma.knowledgeIngestionState.findUnique({
      where: {
        knowledgeItemId_knowledgeVersion: {
          knowledgeItemId,
          knowledgeVersion,
        },
      },
    });
    return row ? toSnapshot(row) : null;
  }

  async findLatestForItem(
    knowledgeItemId: string,
  ): Promise<KnowledgeIngestionStateSnapshot | null> {
    const row = await this.prisma.knowledgeIngestionState.findFirst({
      where: { knowledgeItemId },
      orderBy: { knowledgeVersion: 'desc' },
    });
    return row ? toSnapshot(row) : null;
  }
}

export function toSnapshot(
  row: KnowledgeIngestionState,
): KnowledgeIngestionStateSnapshot {
  return {
    knowledgeItemId: row.knowledgeItemId,
    knowledgeVersion: row.knowledgeVersion,
    status: row.status as KnowledgeIngestionStatus,
    attempts: row.attempts,
    lastError: row.lastError,
    chunkerVersion: row.chunkerVersion,
    embeddingDescriptor: parseEmbeddingDescriptor(row.embeddingDescriptor),
    embeddedAt: row.embeddedAt,
    lockedUntil: row.lockedUntil,
    updatedAt: row.updatedAt,
  };
}
