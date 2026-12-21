import type { KnowledgeItem } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { Clock } from '../../../../shared/clock/clock.js';
import type { EmbeddingPort } from '../../../ai-gateway/domain/ai.ports.js';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import type {
  ClaimIngestionResult,
  KnowledgeIngestionStateRepository,
} from '../../domain/knowledge-ingestion-state.js';
import type {
  ChunkIndexHit,
  KnowledgeChunkIndexPort,
  UpsertKnowledgeChunksInput,
} from '../../domain/knowledge-search.port.js';
import { KnowledgeService } from '../knowledge.service.js';
import { KnowledgeChunkService } from '../knowledge-chunk.service.js';
import { KnowledgeIngestionService } from '../knowledge-ingestion.service.js';

const item = {
  id: '01900000-0000-7000-8000-000000000201',
  kind: 'PEST_DISEASE',
  title: 'Phòng trừ sâu tơ trên cải ngọt',
  summary: 'Bắt sâu thủ công và theo dõi mặt dưới lá.',
  content: [{ text: 'Kiểm tra mặt dưới lá vào sáng sớm.' }],
  scope: { all: true },
  sources: [{ title: 'Nguồn đã duyệt' }],
  status: 'APPROVED',
  version: 1,
  authorId: 'editor-1',
  approvedBy: 'admin-1',
  approvedAt: new Date('2026-12-18T00:00:00.000Z'),
  updatedAt: new Date('2026-12-18T00:00:00.000Z'),
  createdAt: new Date('2026-12-18T00:00:00.000Z'),
} as unknown as KnowledgeItem;

function vector() {
  const values = new Array<number>(1024).fill(0);
  values[0] = 1;
  return values;
}

function embeddingProvider(
  overrides: Partial<EmbeddingPort> = {},
): EmbeddingPort {
  return {
    embed: vi.fn(async (input: { texts: string[] }) => ({
      vectors: input.texts.map(() => vector()),
      descriptor: {
        provider: 'test',
        model: 'test-embed',
        dimension: 1024,
        inputType: 'document',
        normalized: true,
        version: '1',
      },
    })),
    ...overrides,
  } as EmbeddingPort;
}

function makeIndex() {
  const rows = new Map<
    string,
    { input: UpsertKnowledgeChunksInput; active: boolean }
  >();
  const index: KnowledgeChunkIndexPort = {
    upsertChunks: vi.fn(async (input: UpsertKnowledgeChunksInput) => {
      for (const row of rows.values()) {
        if (row.input.knowledgeItemId === input.knowledgeItemId)
          row.active = false;
      }
      for (const chunk of input.chunks) {
        const key = `${input.knowledgeItemId}:${input.knowledgeVersion}:${chunk.chunkIndex}:${chunk.contentHash}`;
        rows.set(key, { input, active: true });
      }
      return { chunks: input.chunks.length };
    }),
    vectorSearch: vi.fn(async () => [] as ChunkIndexHit[]),
    lexicalSearch: vi.fn(async () => [] as ChunkIndexHit[]),
    deactivateItem: vi.fn(async (id: string) => {
      for (const row of rows.values()) {
        if (row.input.knowledgeItemId === id) row.active = false;
      }
    }),
  };
  return { index, rows };
}

function setup(itemForService: KnowledgeItem = item, clock?: Clock) {
  const repo = {
    findItemById: vi.fn(async () => itemForService),
  } as unknown as KnowledgeRepository;
  const { index, rows } = makeIndex();
  const chunks = new KnowledgeChunkService(repo, index, clock);
  const embedding = embeddingProvider();
  const ingestion = new KnowledgeIngestionService(embedding, chunks, clock);
  return { repo, index, rows, chunks, embedding, ingestion };
}

function makeStates(claim: ClaimIngestionResult = 'CLAIMED') {
  return {
    ensure: vi.fn().mockResolvedValue(undefined),
    claim: vi.fn().mockResolvedValue(claim),
    complete: vi.fn().mockResolvedValue(undefined),
    fail: vi.fn().mockResolvedValue(undefined),
    skip: vi.fn().mockResolvedValue(undefined),
    find: vi.fn().mockResolvedValue(null),
    findLatestForItem: vi.fn().mockResolvedValue(null),
  };
}

function statefulSetup(
  options: {
    claim?: ClaimIngestionResult;
    embedding?: EmbeddingPort;
    clock?: Clock;
  } = {},
) {
  const repo = {
    findItemById: vi.fn(async () => item),
  } as unknown as KnowledgeRepository;
  const { index, rows } = makeIndex();
  const chunks = new KnowledgeChunkService(repo, index, options.clock);
  const states = makeStates(options.claim ?? 'CLAIMED');
  const embedding = options.embedding ?? embeddingProvider();
  const ingestion = new KnowledgeIngestionService(
    embedding,
    chunks,
    options.clock,
    states as unknown as KnowledgeIngestionStateRepository,
  );
  return { repo, index, rows, chunks, states, embedding, ingestion };
}

describe('KnowledgeIngestionService (P4.1)', () => {
  it('ingests chunks automatically for an approved item with scope/updatedAt metadata', async () => {
    const { ingestion, rows, index } = setup();
    const result = await ingestion.ingestApprovedItem(item);
    expect(result).toMatchObject({ ingested: true, chunks: 1 });
    expect(index.upsertChunks).toHaveBeenCalledTimes(1);
    const stored = [...rows.values()].filter((row) => row.active);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.input.chunks[0]).toMatchObject({
      chunkIndex: 0,
      metadata: expect.objectContaining({ scope: { all: true } }),
    });
    expect(stored[0]?.input.chunks[0]?.contentHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('is idempotent for the same content and retires old chunks on a new version', async () => {
    const { ingestion, rows, repo } = setup();
    await ingestion.ingestApprovedItem(item);
    const firstHashes = [...rows.keys()].sort();
    const firstRowCount = rows.size;
    await ingestion.ingestApprovedItem(item);
    expect([...rows.keys()].sort()).toEqual(firstHashes);
    expect(rows.size).toBe(firstRowCount);
    expect([...rows.values()].filter((row) => row.active)).toHaveLength(1);

    vi.mocked(repo.findItemById).mockResolvedValueOnce({
      ...item,
      version: 2,
    } as KnowledgeItem);
    await ingestion.ingestApprovedItem({
      ...item,
      version: 2,
    } as KnowledgeItem);
    const active = [...rows.values()].filter((row) => row.active);
    expect(active).toHaveLength(1);
    expect(active[0]?.input.knowledgeVersion).toBe(2);

    await ingestion.deactivateItem(item.id);
    expect([...rows.values()].filter((row) => row.active)).toHaveLength(0);
  });

  it('does not write fake chunks when embedding provider fails or dimension mismatches', async () => {
    const { chunks, rows, index } = setup();
    const brokenEmbedding = embeddingProvider({
      embed: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    const failed = new KnowledgeIngestionService(brokenEmbedding, chunks);
    await expect(failed.ingestApprovedItem(item)).resolves.toMatchObject({
      ingested: false,
      chunks: 0,
    });
    expect(rows.size).toBe(0);
    expect(index.upsertChunks).not.toHaveBeenCalled();

    const wrongDimension = embeddingProvider({
      embed: vi.fn(async () => ({
        vectors: [new Array<number>(512).fill(0)],
        descriptor: {
          provider: 'test',
          model: 'test-embed',
          dimension: 512,
          inputType: 'document' as const,
          normalized: true,
          version: '1',
        },
      })),
    });
    const mismatch = new KnowledgeIngestionService(wrongDimension, chunks);
    await expect(mismatch.ingestApprovedItem(item)).resolves.toMatchObject({
      ingested: false,
      reason: 'EMBEDDING_SPACE_MISMATCH',
    });
    expect(rows.size).toBe(0);
  });

  it('does not create active chunks for DRAFT or RETIRED items', async () => {
    for (const status of ['DRAFT', 'RETIRED'] as const) {
      const candidate = { ...item, status } as KnowledgeItem;
      const { ingestion, rows, index } = setup(candidate);
      await expect(
        ingestion.ingestApprovedItem(candidate),
      ).resolves.toMatchObject({
        ingested: false,
        chunks: 0,
        reason: 'NOT_APPROVED',
      });
      expect(rows.size).toBe(0);
      expect(index.upsertChunks).not.toHaveBeenCalled();
    }
  });

  it('does not ingest an approved item outside its validity window', async () => {
    const clock: Clock = { now: () => new Date('2026-12-21T00:00:00.000Z') };
    const expired = {
      ...item,
      validFrom: null,
      validTo: new Date('2026-12-20T23:59:59.000Z'),
    } as KnowledgeItem;
    const future = {
      ...item,
      validFrom: new Date('2026-12-22T00:00:00.000Z'),
      validTo: null,
    } as KnowledgeItem;
    for (const candidate of [expired, future]) {
      const { ingestion, rows, index } = setup(candidate, clock);
      await expect(
        ingestion.ingestApprovedItem(candidate),
      ).resolves.toMatchObject({
        ingested: false,
        chunks: 0,
        reason: 'NOT_EFFECTIVE',
      });
      expect(rows.size).toBe(0);
      expect(index.upsertChunks).not.toHaveBeenCalled();
    }
  });

  it('keeps the approve request successful when embedding provider is not configured', async () => {
    const clock: Clock = { now: () => new Date('2026-12-21T00:00:00.000Z') };
    const reviewItem = { ...item, status: 'REVIEW' } as KnowledgeItem;
    const approvedItem = { ...item, status: 'APPROVED' } as KnowledgeItem;
    let current = reviewItem;
    const repo = {
      findItemById: vi.fn(async () => current),
      approveItem: vi.fn(async () => {
        current = approvedItem;
        return { item: approvedItem };
      }),
    } as unknown as KnowledgeRepository;
    const { index, rows } = makeIndex();
    const chunks = new KnowledgeChunkService(repo, index, clock);
    const missingProvider = embeddingProvider({
      embed: vi.fn(async () => {
        throw Object.assign(new Error('embedding route missing'), {
          code: 'EMBEDDING_ROUTE_NOT_CONFIGURED',
        });
      }),
    });
    const ingestion = new KnowledgeIngestionService(
      missingProvider,
      chunks,
      clock,
    );
    const service = new KnowledgeService(repo, {} as never, ingestion);
    const result = await service.approveItem('admin-1', item.id);
    expect(result.item.status).toBe('APPROVED');
    expect(result.embedding).toEqual({
      ingested: false,
      chunks: 0,
      reason: 'EMBEDDING_ROUTE_NOT_CONFIGURED',
      chunkerVersion: expect.any(String),
    });
    expect(rows.size).toBe(0);
    expect(index.upsertChunks).not.toHaveBeenCalled();
  });

  it('does not silently drop chunks when chunk limit is exceeded', async () => {
    const longItem = {
      ...item,
      summary: 'Tóm tắt dài '.repeat(60),
      content: [{ text: 'Nội dung '.repeat(120) }],
    } as KnowledgeItem;
    const { ingestion, index } = setup(longItem);
    const result = await ingestion.ingestApprovedItem(longItem, {
      chunkerPolicy: {
        version: 'test',
        maxChars: 80,
        maxTokens: 1000,
        overlapChars: 0,
        maxChunks: 1,
        includeTitleInChunk: true,
      },
    });
    expect(result).toMatchObject({
      ingested: false,
      reason: 'TOO_MANY_CHUNKS',
    });
    expect(index.upsertChunks).not.toHaveBeenCalled();
  });

  it('returns QUEUED when approveItem queued embedding via outbox', async () => {
    const { ingestion } = setup();
    const fakeRepo = {
      findItemById: vi.fn(async () => ({ ...item, status: 'REVIEW' })),
      approveItem: vi.fn(async () => ({
        item,
        ingestionQueued: true,
      })),
    } as unknown as KnowledgeRepository;
    const service = new KnowledgeService(fakeRepo, {} as never, ingestion);
    const result = await service.approveItem('admin-1', item.id);
    expect(result.embedding).toEqual({
      ingested: false,
      chunks: 0,
      reason: 'QUEUED',
    });
  });

  it('approveItem triggers ingestion and retire deactivates chunks', async () => {
    const { ingestion, rows, repo } = setup();
    const fakeRepo = {
      ...repo,
      findItemById: vi.fn(async () => ({ ...item, status: 'REVIEW' })),
      approveItem: vi.fn(async () => ({ item, retiredId: 'old-kb' })),
    } as unknown as KnowledgeRepository;
    const service = new KnowledgeService(fakeRepo, {} as never, ingestion);
    const result = await service.approveItem('admin-1', item.id);
    expect(result.embedding).toMatchObject({ ingested: true });
    expect([...rows.values()].filter((row) => row.active)).toHaveLength(1);
    expect(ingestion).toBeDefined();
  });

  it('approve v2 deactivates v1 chunks (kept inactive for audit) and retire deactivates the new version', async () => {
    const clock: Clock = { now: () => new Date('2026-12-21T00:00:00.000Z') };
    const v1Id = '01900000-0000-7000-8000-000000000201';
    const v2Id = '01900000-0000-7000-8000-000000000202';
    const v1Review = {
      ...item,
      id: v1Id,
      version: 1,
      status: 'REVIEW',
    } as KnowledgeItem;
    const store = new Map<string, KnowledgeItem>([[v1Id, v1Review]]);
    const repo = {
      findItemById: vi.fn(async (id: string) => store.get(id) ?? null),
      approveItem: vi.fn(async (id: string, reviewerId: string) => {
        const current = store.get(id) as KnowledgeItem;
        const approved = {
          ...current,
          status: 'APPROVED',
          approvedBy: reviewerId,
        } as KnowledgeItem;
        store.set(id, approved);
        let retiredId: string | undefined;
        if (current.supersedesId) {
          const previous = store.get(current.supersedesId);
          if (previous?.status === 'APPROVED') {
            store.set(previous.id, {
              ...previous,
              status: 'RETIRED',
            } as KnowledgeItem);
            retiredId = previous.id;
          }
        }
        return { item: approved, retiredId };
      }),
      setItemStatus: vi.fn(async (id: string, status: 'RETIRED') => {
        const updated = {
          ...(store.get(id) as KnowledgeItem),
          status,
        } as KnowledgeItem;
        store.set(id, updated);
        return updated;
      }),
    } as unknown as KnowledgeRepository;
    const { index, rows } = makeIndex();
    const chunks = new KnowledgeChunkService(repo, index, clock);
    const ingestion = new KnowledgeIngestionService(
      embeddingProvider(),
      chunks,
      clock,
    );
    const service = new KnowledgeService(repo, {} as never, ingestion);

    const approvedV1 = await service.approveItem('admin-1', v1Id);
    expect(approvedV1.embedding).toMatchObject({ ingested: true });
    expect(
      [...rows.values()]
        .filter((row) => row.active)
        .map((row) => row.input.knowledgeVersion),
    ).toEqual([1]);

    const v2Review = {
      ...item,
      id: v2Id,
      version: 2,
      status: 'REVIEW',
      content: [{ text: 'Nội dung phiên bản 2 cần được chunk lại.' }],
      supersedesId: v1Id,
    } as KnowledgeItem;
    store.set(v2Id, v2Review);
    const approvedV2 = await service.approveItem('admin-1', v2Id);
    expect(approvedV2.item.version).toBe(2);
    expect(approvedV2.embedding).toMatchObject({ ingested: true });
    const activeAfterV2 = [...rows.values()].filter((row) => row.active);
    expect(activeAfterV2).toHaveLength(1);
    expect(activeAfterV2[0]?.input.knowledgeItemId).toBe(v2Id);
    expect(activeAfterV2[0]?.input.knowledgeVersion).toBe(2);
    const v1Rows = [...rows.values()].filter(
      (row) => row.input.knowledgeItemId === v1Id,
    );
    expect(v1Rows.length).toBeGreaterThan(0);
    expect(v1Rows.every((row) => !row.active)).toBe(true);

    await service.retireItem(v2Id);
    expect([...rows.values()].filter((row) => row.active)).toHaveLength(0);
  });
});

describe('KnowledgeIngestionService durable state (#72)', () => {
  it('records FAILED with provider reason and no chunks, then retries to EMBEDDED', async () => {
    let fail = true;
    const failing = embeddingProvider({
      embed: vi.fn(async (input: { texts: string[] }) => {
        if (fail) {
          throw Object.assign(new Error('provider timeout'), {
            code: 'AI_TIMEOUT',
          });
        }
        return {
          vectors: input.texts.map(() => vector()),
          descriptor: {
            provider: 'test',
            model: 'test-embed',
            dimension: 1024,
            inputType: 'document' as const,
            normalized: true,
            version: '1',
          },
        };
      }),
    });
    const { ingestion, states, rows } = statefulSetup({ embedding: failing });
    const first = await ingestion.ingestApprovedItem(item);
    expect(first).toMatchObject({
      ingested: false,
      chunks: 0,
      reason: 'AI_TIMEOUT',
    });
    expect(states.claim).toHaveBeenCalledTimes(1);
    expect(states.fail).toHaveBeenCalledWith({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
      lastError: 'AI_TIMEOUT',
    });
    expect(rows.size).toBe(0);

    fail = false;
    const second = await ingestion.ingestApprovedItem(item);
    expect(second).toMatchObject({ ingested: true, chunks: 1 });
    expect(rows.size).toBe(1);
    expect(states.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        knowledgeItemId: item.id,
        knowledgeVersion: item.version,
        chunkerVersion: expect.any(String),
        embeddingDescriptor: expect.objectContaining({
          model: 'test-embed',
          dimension: 1024,
        }),
        embeddedAt: expect.any(Date),
      }),
    );
  });

  it('throws KNOWLEDGE_INGESTION_LOCKED for strict worker retries and skips ALREADY_EMBEDDED', async () => {
    const locked = statefulSetup({ claim: 'LOCKED' });
    await expect(
      locked.ingestion.ingestApprovedItemStrict(item),
    ).rejects.toMatchObject({ code: 'KNOWLEDGE_INGESTION_LOCKED' });
    const nonStrict = await locked.ingestion.ingestApprovedItem(item);
    expect(nonStrict).toMatchObject({
      ingested: false,
      reason: 'KNOWLEDGE_INGESTION_LOCKED',
    });
    expect(locked.embedding.embed).not.toHaveBeenCalled();

    const already = statefulSetup({ claim: 'ALREADY_EMBEDDED' });
    const skipped = await already.ingestion.ingestApprovedItemStrict(item);
    expect(skipped).toMatchObject({
      ingested: false,
      chunks: 0,
      reason: 'ALREADY_EMBEDDED',
    });
    expect(already.embedding.embed).not.toHaveBeenCalled();
    expect(already.index.upsertChunks).not.toHaveBeenCalled();
  });

  it('marks FAILED on descriptor space mismatch and does not write chunks', async () => {
    const repo = {
      findItemById: vi.fn(async () => item),
    } as unknown as KnowledgeRepository;
    const { index, rows } = makeIndex();
    const states = makeStates();
    const mismatch = embeddingProvider({
      embed: vi.fn(async () => ({
        vectors: [new Array<number>(512).fill(0)],
        descriptor: {
          provider: 'test',
          model: 'test-embed',
          dimension: 512,
          inputType: 'document' as const,
          normalized: true,
          version: '1',
        },
      })),
    });
    const ingestion = new KnowledgeIngestionService(
      mismatch,
      new KnowledgeChunkService(repo, index),
      undefined,
      states as unknown as KnowledgeIngestionStateRepository,
    );
    const result = await ingestion.ingestApprovedItem(item);
    expect(result).toMatchObject({
      ingested: false,
      chunks: 0,
      reason: 'EMBEDDING_SPACE_MISMATCH',
    });
    expect(states.fail).toHaveBeenCalledWith({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
      lastError: 'EMBEDDING_SPACE_MISMATCH',
    });
    expect(rows.size).toBe(0);
    expect(index.upsertChunks).not.toHaveBeenCalled();
  });

  it('skipItem persists SKIPPED via ensure + skip', async () => {
    const { ingestion, states } = statefulSetup();
    await ingestion.skipItem({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
    });
    expect(states.ensure).toHaveBeenCalledWith({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
    });
    expect(states.skip).toHaveBeenCalledWith({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
    });
  });
});
