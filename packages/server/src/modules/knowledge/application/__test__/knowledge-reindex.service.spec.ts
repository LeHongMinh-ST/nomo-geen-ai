import type { KnowledgeItem } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { Clock } from '../../../../shared/clock/clock.js';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import { KNOWLEDGE_CHUNKER_VERSION } from '../../domain/knowledge-chunker.js';
import type { KnowledgeChunkIndexPort } from '../../domain/knowledge-search.port.js';
import type { KnowledgeIngestionService } from '../knowledge-ingestion.service.js';
import { KnowledgeReindexService } from '../knowledge-reindex.service.js';

const approved = {
  id: '01900000-0000-7000-8000-000000000201',
  kind: 'GUIDE',
  title: 'Tài liệu mẫu',
  summary: 'Tóm tắt mẫu',
  content: [{ type: 'paragraph', text: 'Nội dung mẫu để tạo chunk.' }],
  scope: { all: true },
  sources: [{ title: 'Nguồn mẫu' }],
  status: 'APPROVED',
  version: 1,
  updatedAt: new Date('2026-12-20T00:00:00.000Z'),
} as unknown as KnowledgeItem;

function makeService(
  options: {
    items?: KnowledgeItem[];
    active?: { chunks: number; chunkerVersions: string[] };
    ingested?: { ingested: boolean; chunks: number; reason?: string };
    clock?: Clock;
  } = {},
) {
  const repo = {
    findApprovedItems: vi.fn().mockResolvedValue(options.items ?? [approved]),
    findApprovedItemsByIds: vi
      .fn()
      .mockResolvedValue(options.items ?? [approved]),
  } as unknown as KnowledgeRepository;
  const ingestion = {
    ingestApprovedItem: vi
      .fn()
      .mockResolvedValue(options.ingested ?? { ingested: true, chunks: 1 }),
  } as unknown as KnowledgeIngestionService;
  const index = {
    getActiveStatus: vi
      .fn()
      .mockResolvedValue(options.active ?? { chunks: 0, chunkerVersions: [] }),
  } as unknown as KnowledgeChunkIndexPort;
  return {
    service: new KnowledgeReindexService(repo, ingestion, index, options.clock),
    repo,
    ingestion,
    index,
  };
}

describe('KnowledgeReindexService (#72)', () => {
  it('dry-run reports chunks without writing or calling embedding', async () => {
    const { service, ingestion } = makeService();
    const summary = await service.run({ dryRun: true });
    expect(summary).toMatchObject({
      dryRun: true,
      total: 1,
      embedded: 0,
      chunks: expect.any(Number),
    });
    expect(summary.items[0]).toMatchObject({ status: 'would_embed' });
    expect(ingestion.ingestApprovedItem).not.toHaveBeenCalled();
  });

  it('skips already embedded items with current chunker version unless force', async () => {
    const { service, ingestion } = makeService({
      active: { chunks: 2, chunkerVersions: [KNOWLEDGE_CHUNKER_VERSION] },
    });
    const skipped = await service.run({ limit: 5 });
    expect(skipped.skipped).toBe(1);
    expect(ingestion.ingestApprovedItem).not.toHaveBeenCalled();

    const forced = await service.run({ force: true });
    expect(forced.embedded).toBe(1);
    expect(ingestion.ingestApprovedItem).toHaveBeenCalledOnce();
  });

  it('skips approved items outside their validity window', async () => {
    const clock: Clock = { now: () => new Date('2026-12-21T00:00:00.000Z') };
    const expired = {
      ...approved,
      validTo: new Date('2026-12-20T00:00:00.000Z'),
    } as KnowledgeItem;
    const { service, ingestion } = makeService({
      items: [expired],
      clock,
    });
    const summary = await service.run({ limit: 5 });
    expect(summary.skipped).toBe(1);
    expect(summary.embedded).toBe(0);
    expect(summary.items[0]).toMatchObject({
      status: 'skipped',
      reason: 'NOT_EFFECTIVE',
    });
    expect(ingestion.ingestApprovedItem).not.toHaveBeenCalled();
  });

  it('reports failures without aborting the batch', async () => {
    const { service } = makeService({
      items: [
        approved,
        {
          ...approved,
          id: '01900000-0000-7000-8000-000000000202',
        } as KnowledgeItem,
      ],
      ingested: { ingested: false, chunks: 0, reason: 'EMBEDDING_FAILED' },
    });
    const summary = await service.run({ limit: 10 });
    expect(summary).toMatchObject({
      total: 2,
      embedded: 0,
      failed: 2,
      chunks: 0,
    });
    expect(summary.items[0]?.reason).toBe('EMBEDDING_FAILED');
  });
});
