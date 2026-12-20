import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import type { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../../domain/knowledge.events.js';
import { PrismaKnowledgeRepository } from '../prisma-knowledge.repository.js';

describe('PrismaKnowledgeRepository approve outbox (#72)', () => {
  it('queues knowledge.embedding.requested in the approve transaction', async () => {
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
});
