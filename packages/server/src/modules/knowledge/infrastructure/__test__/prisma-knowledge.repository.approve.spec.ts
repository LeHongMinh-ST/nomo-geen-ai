import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import type { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../../domain/knowledge.events.js';
import { DEFAULT_KNOWLEDGE_CHUNKER_POLICY } from '../../domain/knowledge-chunker.js';
import { PrismaKnowledgeRepository } from '../prisma-knowledge.repository.js';

describe('PrismaKnowledgeRepository approve outbox (#72)', () => {
  it('queues knowledge.embedding.requested + PENDING state in the approve transaction', async () => {
    const tx = {
      knowledgeItem: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: '01900000-0000-7000-8000-000000000201',
          supersedesId: null,
          version: 2,
          status: 'REVIEW',
        }),
        update: vi.fn().mockResolvedValue({
          id: '01900000-0000-7000-8000-000000000201',
          version: 2,
          status: 'APPROVED',
        }),
        updateMany: vi.fn(),
      },
      knowledgeIngestionState: {
        upsert: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn(),
      },
    };
    const prisma = {
      $transaction: vi.fn(
        async (callback: (client: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    } as unknown as PrismaService;
    const outbox = {
      add: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;
    const repo = new PrismaKnowledgeRepository(prisma, outbox);
    const result = await repo.approveItem(
      '01900000-0000-7000-8000-000000000201',
      'admin-1',
    );
    expect(result.ingestionQueued).toBe(true);
    expect(tx.knowledgeIngestionState.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          knowledgeItemId_knowledgeVersion: {
            knowledgeItemId: '01900000-0000-7000-8000-000000000201',
            knowledgeVersion: 2,
          },
        },
        create: expect.objectContaining({
          knowledgeItemId: '01900000-0000-7000-8000-000000000201',
          knowledgeVersion: 2,
          status: 'PENDING',
          attempts: 0,
          chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
        }),
      }),
    );
    expect(outbox.add).toHaveBeenCalledWith(
      expect.objectContaining({ knowledgeItem: tx.knowledgeItem }),
      expect.objectContaining({
        type: KNOWLEDGE_INGESTION_EVENT,
        aggregateId: '01900000-0000-7000-8000-000000000201',
        payload: {
          knowledgeItemId: '01900000-0000-7000-8000-000000000201',
          knowledgeVersion: 2,
        },
      }),
    );
  });

  it('marks the superseded item state SKIPPED when approving a new version and on retire', async () => {
    const tx = {
      knowledgeItem: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: '01900000-0000-7000-8000-000000000202',
          supersedesId: '01900000-0000-7000-8000-000000000201',
          version: 2,
          status: 'REVIEW',
        }),
        update: vi.fn(async (args: { data: { status: string } }) => ({
          id: '01900000-0000-7000-8000-000000000202',
          version: 2,
          status: args.data.status,
        })),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      knowledgeIngestionState: {
        upsert: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      $transaction: vi.fn(
        async (callback: (client: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    } as unknown as PrismaService;
    const repo = new PrismaKnowledgeRepository(prisma);
    const approved = await repo.approveItem(
      '01900000-0000-7000-8000-000000000202',
      'admin-1',
    );
    expect(approved.retiredId).toBe('01900000-0000-7000-8000-000000000201');
    expect(tx.knowledgeIngestionState.updateMany).toHaveBeenCalledWith({
      where: { knowledgeItemId: '01900000-0000-7000-8000-000000000201' },
      data: { status: 'SKIPPED', lockedUntil: null },
    });

    tx.knowledgeIngestionState.updateMany.mockClear();
    const retired = await repo.setItemStatus(
      '01900000-0000-7000-8000-000000000202',
      'RETIRED',
    );
    expect(retired.status).toBe('RETIRED');
    expect(tx.knowledgeIngestionState.updateMany).toHaveBeenCalledWith({
      where: { knowledgeItemId: '01900000-0000-7000-8000-000000000202' },
      data: { status: 'SKIPPED', lockedUntil: null },
    });
  });
});
