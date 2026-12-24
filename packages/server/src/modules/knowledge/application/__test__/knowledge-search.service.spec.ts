import { Logger } from '@nestjs/common';
import type { KnowledgeItem } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  EmbeddingPort,
  EmbeddingResult,
  RerankerPort,
} from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type { Clock } from '../../../../shared/clock/clock.js';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import type { KnowledgeChunkIndexPort } from '../../domain/knowledge-search.port.js';
import { KnowledgeSearchService } from '../knowledge-search.service.js';

const approvedItem = {
  id: '01900000-0000-7000-8000-000000000201',
  kind: 'PEST_DISEASE',
  title: 'Phòng trừ sâu tơ trên cải ngọt',
  summary: 'Bắt sâu thủ công và theo dõi mặt dưới lá.',
  content: [{ text: 'Kiểm tra mặt dưới lá vào sáng sớm.' }],
  scope: { all: true },
  sources: [{ title: 'Nguồn đã duyệt' }],
  status: 'APPROVED',
  version: 1,
  validFrom: null,
  validTo: null,
  supersedesId: null,
  authorId: '01900000-0000-7000-8000-000000000101',
  approvedBy: '01900000-0000-7000-8000-000000000102',
  approvedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
} as unknown as KnowledgeItem;

function embeddingResult(): EmbeddingResult {
  const vector = new Array<number>(1024).fill(0);
  vector[0] = 1;
  return {
    vectors: [vector],
    descriptor: {
      provider: 'voyage',
      model: 'voyage-4',
      dimension: 1024,
      inputType: 'query',
      normalized: true,
      version: '1',
    },
  };
}

function makeSearch(options: {
  embedding?: Partial<EmbeddingPort>;
  index?: Partial<KnowledgeChunkIndexPort>;
  reranker?: Partial<RerankerPort>;
  items?: KnowledgeItem[];
  clock?: Clock;
}): KnowledgeSearchService {
  const repo = {
    findApprovedItems: vi
      .fn()
      .mockResolvedValue(options.items ?? [approvedItem]),
  } as unknown as KnowledgeRepository;
  const index = {
    vectorSearch: vi.fn().mockResolvedValue([]),
    lexicalSearch: vi.fn().mockResolvedValue([]),
    ...options.index,
  } as unknown as KnowledgeChunkIndexPort;
  const embedding = {
    embed: vi.fn().mockResolvedValue(embeddingResult()),
    ...options.embedding,
  } as unknown as EmbeddingPort;
  const reranker = {
    rerank: vi.fn().mockRejectedValue(new Error('not configured')),
    ...options.reranker,
  } as unknown as RerankerPort;
  return new KnowledgeSearchService(
    repo,
    index,
    embedding,
    reranker,
    options.clock,
  );
}

describe('KnowledgeSearchService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('merges vector and lexical hits by RRF and applies reranker', async () => {
    const chunkA = {
      chunkId: 'chunk-a',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Nội dung A',
      metadata: {},
      vectorScore: 0.9,
      lexicalScore: 0.2,
    };
    const chunkB = {
      chunkId: 'chunk-b',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Nội dung B',
      metadata: {},
      vectorScore: 0.5,
      lexicalScore: 0.8,
    };
    const service = makeSearch({
      index: {
        vectorSearch: vi.fn().mockResolvedValue([chunkA, chunkB]),
        lexicalSearch: vi.fn().mockResolvedValue([chunkB, chunkA]),
      },
      reranker: {
        rerank: vi.fn().mockResolvedValue({
          scores: [0.1, 0.9],
          indices: [1, 0],
        }),
      },
    });

    const result = await service.search({
      question: 'Sâu tơ trên cải ngọt',
      regionCode: '01',
    });

    expect(result.retrievalMode).toBe('hybrid');
    expect(result.chunks.map((chunk) => chunk.chunkId)).toEqual([
      'chunk-b',
      'chunk-a',
    ]);
    expect(result.kbVersion).toBe(`${approvedItem.id}@1`);
    expect(result.chunks[0]?.excerpt).toBe('Nội dung B');
  });

  it('falls back to approved lexical relevance when vector index is unavailable', async () => {
    const service = makeSearch({
      embedding: {
        embed: vi.fn().mockRejectedValue(new Error('embedding offline')),
      },
      index: {
        vectorSearch: vi.fn().mockRejectedValue(new Error('vector offline')),
        lexicalSearch: vi.fn().mockRejectedValue(new Error('index offline')),
      },
    });
    const result = await service.search({
      question: 'Phòng trừ sâu tơ trên cải ngọt',
      regionCode: '01',
    });

    expect(result.retrievalMode).toBe('fallback');
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]?.chunkId).toBe(`legacy:${approvedItem.id}@1`);
    expect(result.chunks[0]?.excerpt).toContain('Bắt sâu thủ công');
  });

  it('falls back to lexical index when the embedding provider is missing', async () => {
    const hit = {
      chunkId: 'chunk-lexical',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Bắt sâu thủ công vào sáng sớm.',
      metadata: {},
      lexicalScore: 0.9,
    };
    const vectorSearch = vi.fn().mockResolvedValue([]);
    const service = makeSearch({
      embedding: {
        embed: vi.fn(async () => {
          throw Object.assign(new Error('no provider'), {
            code: 'EMBEDDING_ROUTE_NOT_CONFIGURED',
          });
        }),
      },
      index: {
        vectorSearch,
        lexicalSearch: vi.fn().mockResolvedValue([hit]),
      },
    });
    const result = await service.search({ question: 'sâu tơ trên cải ngọt' });
    expect(vectorSearch).not.toHaveBeenCalled();
    expect(result.retrievalMode).toBe('lexical');
    expect(result.fallbackReason).toBe('EMBEDDING_ROUTE_NOT_CONFIGURED');
    expect(result.chunks.map((chunk) => chunk.chunkId)).toEqual([
      'chunk-lexical',
    ]);
  });

  it('does not run vector search when the query embedding dimension mismatches', async () => {
    const base = embeddingResult();
    const hit = {
      chunkId: 'chunk-lexical',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Bắt sâu thủ công vào sáng sớm.',
      metadata: {},
      lexicalScore: 0.9,
    };
    const vectorSearch = vi.fn().mockResolvedValue([]);
    const service = makeSearch({
      embedding: {
        embed: vi.fn(async () => ({
          ...base,
          descriptor: { ...base.descriptor, dimension: 512 },
        })),
      },
      index: {
        vectorSearch,
        lexicalSearch: vi.fn().mockResolvedValue([hit]),
      },
    });
    const result = await service.search({ question: 'sâu tơ trên cải ngọt' });
    expect(vectorSearch).not.toHaveBeenCalled();
    expect(result.fallbackReason).toBe('EMBEDDING_SPACE_MISMATCH');
    expect(result.retrievalMode).toBe('lexical');
    expect(result.chunks).toHaveLength(1);
  });

  it('only searches APPROVED items inside their validity window', async () => {
    const clock: Clock = { now: () => new Date('2026-12-21T00:00:00.000Z') };
    const valid = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000251',
    } as KnowledgeItem;
    const draft = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000252',
      status: 'DRAFT',
    } as KnowledgeItem;
    const expired = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000253',
      validTo: new Date('2026-12-20T00:00:00.000Z'),
    } as KnowledgeItem;
    const future = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000254',
      validFrom: new Date('2026-12-22T00:00:00.000Z'),
    } as KnowledgeItem;
    const lexicalSearch = vi.fn().mockResolvedValue([
      {
        chunkId: 'chunk-valid',
        knowledgeItemId: valid.id,
        knowledgeVersion: 1,
        content: 'Bắt sâu thủ công vào sáng sớm.',
        metadata: {},
        lexicalScore: 0.9,
      },
    ]);
    const service = makeSearch({
      items: [valid, draft, expired, future],
      clock,
      embedding: {
        embed: vi.fn(async () => {
          throw Object.assign(new Error('no provider'), {
            code: 'EMBEDDING_ROUTE_NOT_CONFIGURED',
          });
        }),
      },
      index: { lexicalSearch },
    });
    const result = await service.search({ question: 'sâu tơ trên cải ngọt' });
    expect(lexicalSearch).toHaveBeenCalledWith(
      expect.objectContaining({ knowledgeItemIds: [valid.id] }),
    );
    expect(result.chunks.map((chunk) => chunk.knowledgeItemId)).toEqual([
      valid.id,
    ]);
  });

  it('prefers region-scoped approved sources and carries scope/updatedAt into chunks', async () => {
    const regionItem = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000299',
      title: 'Phòng trừ sâu tơ vùng Hà Nội',
      scope: { regionCodes: ['01'] },
      version: 2,
      updatedAt: new Date('2026-12-19T00:00:00.000Z'),
    } as unknown as KnowledgeItem;
    const repo = {
      findApprovedItems: vi.fn().mockResolvedValue([approvedItem, regionItem]),
    } as unknown as KnowledgeRepository;
    const genericHit = {
      chunkId: 'chunk-generic',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Nội dung chung',
      metadata: {},
      lexicalScore: 0.8,
    };
    const regionHit = {
      chunkId: 'chunk-region',
      knowledgeItemId: regionItem.id,
      knowledgeVersion: 2,
      content: 'Nội dung vùng Hà Nội',
      metadata: {},
      lexicalScore: 0.8,
    };
    const index = {
      vectorSearch: vi.fn().mockResolvedValue([]),
      lexicalSearch: vi.fn().mockResolvedValue([genericHit, regionHit]),
    } as unknown as KnowledgeChunkIndexPort;
    const embedding = {
      embed: vi.fn().mockRejectedValue(new Error('no embedding')),
    } as unknown as EmbeddingPort;
    const reranker = {
      rerank: vi.fn().mockRejectedValue(new Error('not configured')),
    } as unknown as RerankerPort;
    const service = new KnowledgeSearchService(
      repo,
      index,
      embedding,
      reranker,
    );
    const result = await service.search({
      question: 'Phòng trừ sâu tơ trên cải ngọt',
      regionCode: '01',
    });
    expect(result.chunks[0]?.knowledgeItemId).toBe(regionItem.id);
    expect(result.chunks[0]?.scope).toEqual({ regionCodes: ['01'] });
    expect(result.chunks[0]?.updatedAt).toBe('2026-12-19T00:00:00.000Z');
  });

  it('ranks commune > province > national and filters out other regions', async () => {
    const national = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000301',
      title: 'Phòng trừ sâu tơ toàn quốc',
      scope: { all: true },
      version: 1,
      updatedAt: new Date('2026-12-18T00:00:00.000Z'),
    } as unknown as KnowledgeItem;
    const province = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000302',
      title: 'Phòng trừ sâu tơ tỉnh Hà Nội',
      scope: { regionCodes: ['01'] },
      version: 1,
      updatedAt: new Date('2026-12-19T00:00:00.000Z'),
    } as unknown as KnowledgeItem;
    const commune = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000303',
      title: 'Phòng trừ sâu tơ xã Ba Đình',
      scope: { communeCodes: ['00004'], regionCodes: ['01'] },
      version: 1,
      updatedAt: new Date('2026-12-20T00:00:00.000Z'),
    } as unknown as KnowledgeItem;
    const otherProvince = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000304',
      title: 'Phòng trừ sâu tơ Hồ Chí Minh',
      scope: { regionCodes: ['79'] },
      version: 1,
    } as unknown as KnowledgeItem;
    const otherCommune = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000305',
      title: 'Phòng trừ sâu tơ xã khác',
      scope: { communeCodes: ['00005'], regionCodes: ['01'] },
      version: 1,
    } as unknown as KnowledgeItem;
    const itemIds = new Set([
      national.id,
      province.id,
      commune.id,
      otherProvince.id,
      otherCommune.id,
    ]);
    const lexicalSearch = vi.fn(async (input: { knowledgeItemIds: string[] }) =>
      input.knowledgeItemIds.map((id, index) => ({
        chunkId: `chunk-${id}`,
        knowledgeItemId: id,
        knowledgeVersion: 1,
        content: `Nội dung ${id}`,
        metadata: {},
        lexicalScore: 0.8 - index * 0.01,
      })),
    );
    const service = makeSearch({
      items: [national, province, commune, otherProvince, otherCommune],
      embedding: {
        embed: vi.fn(async () => {
          throw Object.assign(new Error('no provider'), {
            code: 'EMBEDDING_ROUTE_NOT_CONFIGURED',
          });
        }),
      },
      index: { lexicalSearch },
    });
    const result = await service.search({
      question: 'Phòng trừ sâu tơ trên cải ngọt',
      regionCode: '01',
      communeCode: '00004',
    });
    const passedIds = lexicalSearch.mock.calls[0]?.[0]?.knowledgeItemIds ?? [];
    expect(new Set(passedIds)).toEqual(
      new Set([national.id, province.id, commune.id]),
    );
    expect(result.chunks.map((chunk) => chunk.knowledgeItemId)).toEqual([
      commune.id,
      province.id,
      national.id,
    ]);
    expect(result.chunks[0]?.sources).toEqual([{ title: 'Nguồn đã duyệt' }]);
    expect(result.chunks[0]?.kind).toBe('PEST_DISEASE');
    expect(result.chunks[0]?.status).toBe('APPROVED');
    expect(itemIds.has(result.chunks[0]?.knowledgeItemId ?? '')).toBe(true);
  });

  it('reports NO_CHUNKS fallback with diagnostics when both indexes return no hits', async () => {
    const service = makeSearch({
      index: {
        vectorSearch: vi.fn().mockResolvedValue([]),
        lexicalSearch: vi.fn().mockResolvedValue([]),
      },
    });

    const result = await service.search({
      question: 'Phòng trừ sâu tơ trên cải ngọt',
    });

    expect(result.retrievalMode).toBe('fallback');
    expect(result.fallbackReason).toBe('NO_CHUNKS');
    expect(result.diagnostics).toMatchObject({
      vectorHits: 0,
      lexicalHits: 0,
      rerankApplied: false,
      fallbackReason: 'NO_CHUNKS',
      embeddingDescriptor: expect.objectContaining({
        model: 'voyage-4',
        dimension: 1024,
      }),
    });
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]?.chunkId).toBe(`legacy:${approvedItem.id}@1`);
    expect(result.kbVersion).toBe(`${approvedItem.id}@1`);
  });

  it('logs structured rag.search metadata without PII on hybrid success', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const debug = vi
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    const question = 'Nguyễn Văn A 0912345678 hỏi phòng trừ sâu tơ';
    const chunkA = {
      chunkId: 'chunk-a',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Bí mật nội dung chunk A',
      metadata: {},
      vectorScore: 0.9,
      lexicalScore: 0.2,
    };
    const chunkB = {
      chunkId: 'chunk-b',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Bí mật nội dung chunk B',
      metadata: {},
      vectorScore: 0.5,
      lexicalScore: 0.8,
    };
    const service = makeSearch({
      index: {
        vectorSearch: vi.fn().mockResolvedValue([chunkA, chunkB]),
        lexicalSearch: vi.fn().mockResolvedValue([chunkB, chunkA]),
      },
      reranker: {
        rerank: vi.fn().mockResolvedValue({
          scores: [0.1, 0.9],
          indices: [1, 0],
        }),
      },
    });

    const result = await service.search({ question });
    expect(result.retrievalMode).toBe('hybrid');
    expect(result.fallbackReason).toBeUndefined();

    const logs = debug.mock.calls
      .map(
        ([message]) => JSON.parse(String(message)) as Record<string, unknown>,
      )
      .filter((entry) => entry.event === 'rag.search');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      event: 'rag.search',
      retrievalMode: 'hybrid',
      vectorHits: 2,
      lexicalHits: 2,
      rerankApplied: true,
      fallbackReason: null,
      model: 'voyage-4',
      embeddingDescriptor: expect.objectContaining({
        model: 'voyage-4',
        dimension: 1024,
      }),
      kbVersion: `${approvedItem.id}@1`,
    });
    expect(logs[0]?.latencyMs).toEqual(expect.any(Number));
    expect(logs[0]?.latencyMs as number).toBeGreaterThanOrEqual(0);
    const serialized = JSON.stringify(logs[0]);
    expect(serialized).not.toContain(question);
    expect(serialized).not.toContain('Nguyễn');
    expect(serialized).not.toContain('0912345678');
    expect(serialized).not.toContain('Bí mật nội dung chunk');
    expect(Object.keys(logs[0] ?? {})).not.toEqual(
      expect.arrayContaining(['question', 'content', 'excerpt']),
    );
  });

  it('logs fallbackReason, retrievalMode and hit counts without PII for error branches', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const debug = vi
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    const question = 'Nguyễn Văn A 0912345678 hỏi phòng trừ sâu tơ';
    const hit = {
      chunkId: 'chunk-lexical',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Bí mật nội dung chunk',
      metadata: {},
      lexicalScore: 0.9,
    };

    const embeddingFailure = makeSearch({
      embedding: {
        embed: vi.fn().mockRejectedValue(new Error('provider down')),
      },
      index: {
        vectorSearch: vi.fn().mockResolvedValue([]),
        lexicalSearch: vi.fn().mockResolvedValue([hit]),
      },
    });
    const embeddingOutcome = await embeddingFailure.search({ question });
    expect(embeddingOutcome).toMatchObject({
      retrievalMode: 'lexical',
      fallbackReason: 'EMBEDDING_UNAVAILABLE',
      diagnostics: {
        vectorHits: 0,
        lexicalHits: 1,
        rerankApplied: false,
        fallbackReason: 'EMBEDDING_UNAVAILABLE',
      },
    });

    const vectorFailure = makeSearch({
      index: {
        vectorSearch: vi.fn().mockRejectedValue(new Error('vector down')),
        lexicalSearch: vi.fn().mockResolvedValue([hit]),
      },
    });
    const vectorResult = await vectorFailure.search({ question });
    expect(vectorResult).toMatchObject({
      retrievalMode: 'lexical',
      fallbackReason: 'VECTOR_ERROR',
      diagnostics: {
        vectorHits: 0,
        lexicalHits: 1,
        rerankApplied: false,
        fallbackReason: 'VECTOR_ERROR',
      },
    });

    const base = embeddingResult();
    const mismatchSearch = makeSearch({
      embedding: {
        embed: vi.fn(async () => ({
          ...base,
          descriptor: { ...base.descriptor, dimension: 512 },
        })),
      },
      index: {
        vectorSearch: vi.fn().mockResolvedValue([]),
        lexicalSearch: vi.fn().mockResolvedValue([hit]),
      },
    });
    const mismatchResult = await mismatchSearch.search({ question });
    expect(mismatchResult).toMatchObject({
      retrievalMode: 'lexical',
      fallbackReason: 'EMBEDDING_SPACE_MISMATCH',
      diagnostics: {
        vectorHits: 0,
        lexicalHits: 1,
        rerankApplied: false,
        fallbackReason: 'EMBEDDING_SPACE_MISMATCH',
        embeddingDescriptor: expect.objectContaining({ dimension: 512 }),
      },
    });

    const noChunks = makeSearch({
      index: {
        vectorSearch: vi.fn().mockResolvedValue([]),
        lexicalSearch: vi.fn().mockResolvedValue([]),
      },
    });
    const noChunksResult = await noChunks.search({ question });
    expect(noChunksResult).toMatchObject({
      retrievalMode: 'fallback',
      fallbackReason: 'NO_CHUNKS',
      diagnostics: {
        vectorHits: 0,
        lexicalHits: 0,
        rerankApplied: false,
        fallbackReason: 'NO_CHUNKS',
      },
    });

    const logs = debug.mock.calls
      .map(
        ([message]) => JSON.parse(String(message)) as Record<string, unknown>,
      )
      .filter((entry) => entry.event === 'rag.search');
    expect(logs).toHaveLength(4);
    expect(logs).toEqual([
      expect.objectContaining({
        event: 'rag.search',
        retrievalMode: 'lexical',
        vectorHits: 0,
        lexicalHits: 1,
        rerankApplied: false,
        fallbackReason: 'EMBEDDING_UNAVAILABLE',
        model: null,
        embeddingDescriptor: null,
        kbVersion: `${approvedItem.id}@1`,
        latencyMs: expect.any(Number),
      }),
      expect.objectContaining({
        event: 'rag.search',
        retrievalMode: 'lexical',
        vectorHits: 0,
        lexicalHits: 1,
        rerankApplied: false,
        fallbackReason: 'VECTOR_ERROR',
        model: 'voyage-4',
        embeddingDescriptor: expect.objectContaining({ dimension: 1024 }),
        kbVersion: `${approvedItem.id}@1`,
        latencyMs: expect.any(Number),
      }),
      expect.objectContaining({
        event: 'rag.search',
        retrievalMode: 'lexical',
        vectorHits: 0,
        lexicalHits: 1,
        rerankApplied: false,
        fallbackReason: 'EMBEDDING_SPACE_MISMATCH',
        model: 'voyage-4',
        embeddingDescriptor: expect.objectContaining({ dimension: 512 }),
        kbVersion: `${approvedItem.id}@1`,
        latencyMs: expect.any(Number),
      }),
      expect.objectContaining({
        event: 'rag.search',
        retrievalMode: 'fallback',
        vectorHits: 0,
        lexicalHits: 0,
        rerankApplied: false,
        fallbackReason: 'NO_CHUNKS',
        model: 'voyage-4',
        embeddingDescriptor: expect.objectContaining({ dimension: 1024 }),
        kbVersion: `${approvedItem.id}@1`,
        latencyMs: expect.any(Number),
      }),
    ]);
    for (const log of logs) {
      const serialized = JSON.stringify(log);
      expect(serialized).not.toContain(question);
      expect(serialized).not.toContain('Nguyễn');
      expect(serialized).not.toContain('0912345678');
      expect(serialized).not.toContain('Bí mật nội dung chunk');
      expect(Object.keys(log)).not.toEqual(
        expect.arrayContaining(['question', 'content', 'excerpt']),
      );
    }
  });

  it('ranks a species-limited item before an unrestricted item in fallback search', async () => {
    const speciesOnly = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000311',
      scope: { speciesIds: ['CROP_CABBAGE_SWEET'] },
    } as unknown as KnowledgeItem;
    const general = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000312',
      scope: { all: true },
    } as unknown as KnowledgeItem;
    const service = makeSearch({
      items: [general, speciesOnly],
      embedding: {
        embed: vi.fn().mockRejectedValue(new Error('embedding offline')),
      },
      index: {
        vectorSearch: vi.fn().mockRejectedValue(new Error('vector offline')),
        lexicalSearch: vi.fn().mockRejectedValue(new Error('index offline')),
      },
    });

    const result = await service.search({
      question: 'Phòng trừ sâu tơ trên cải ngọt',
      regionCode: '01',
      speciesIds: ['CROP_CABBAGE_SWEET'],
    });

    expect(result.retrievalMode).toBe('fallback');
    expect(result.chunks.map((chunk) => chunk.knowledgeItemId)).toEqual([
      speciesOnly.id,
      general.id,
    ]);
  });

  it('puts the item the question is known to be about first, even when not retrieved', async () => {
    const named = {
      ...approvedItem,
      id: '01900000-0000-7000-8000-000000000204',
      title: 'Phòng trừ bệnh thán thư',
      summary: 'Cắt bỏ lá bệnh.',
    };
    const hit = {
      chunkId: 'chunk-a',
      knowledgeItemId: approvedItem.id,
      knowledgeVersion: 1,
      content: 'Nội dung A',
      metadata: {},
      vectorScore: 0.9,
    };
    const search = (focus: string, item: unknown = named) =>
      makeSearch({
        items: [approvedItem, item as KnowledgeItem],
        index: { vectorSearch: vi.fn().mockResolvedValue([hit]) },
      }).search({
        question: 'Bệnh thán thư chữa như nào',
        focusKnowledgeItemIds: ['missing', focus],
      });

    const result = await search(named.id);
    expect(result.chunks.map((chunk) => chunk.knowledgeItemId)).toEqual([
      named.id,
      approvedItem.id,
    ]);
    expect(result.chunks[0]?.excerpt).toContain('Cắt bỏ lá bệnh.');

    const retired = await search(named.id, { ...named, status: 'RETIRED' });
    expect(retired.chunks.map((chunk) => chunk.knowledgeItemId)).toEqual([
      approvedItem.id,
    ]);
  });

  it('reuses the embedding started while the question was being read', async () => {
    const embed = vi.fn().mockResolvedValue(embeddingResult());
    const service = makeSearch({ embedding: { embed } });
    service.prepare('Lúa bị đạo ôn?');
    service.prepare('Lúa bị đạo ôn?');
    await service.search({ question: 'Lúa bị đạo ôn?' });
    expect(embed).toHaveBeenCalledOnce();
    await service.search({ question: 'Lúa bị đạo ôn?' });
    // The prepared vector is kept for repeated searches, not consumed once.
    expect(embed).toHaveBeenCalledOnce();
  });
});
