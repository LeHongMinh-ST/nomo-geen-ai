import type { KnowledgeItem } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { KnowledgeSearchService } from '../../modules/knowledge/application/knowledge-search.service.js';
import type { KnowledgeRepository } from '../../modules/knowledge/domain/knowledge.repository.js';
import type {
  ChunkIndexHit,
  KnowledgeChunkIndexPort,
} from '../../modules/knowledge/domain/knowledge-search.port.js';
import type {
  EmbeddingPort,
  EmbeddingResult,
  RerankerPort,
} from '../../platform/ai-gateway/domain/ai.ports.js';

const ITEM_ID = '01900000-0000-7000-8000-000000000201';
const approvedItem = {
  id: ITEM_ID,
  kind: 'PEST_DISEASE',
  title: 'Phòng trừ sâu tơ trên cải ngọt',
  summary: 'Bắt sâu thủ công.',
  content: [{ text: 'Kiểm tra mặt dưới lá.' }],
  scope: { all: true },
  sources: [{ title: 'Nguồn đã duyệt' }],
  status: 'APPROVED',
  version: 1,
  validFrom: null,
  validTo: null,
  supersedesId: null,
  authorId: 'editor',
  approvedBy: 'admin',
  approvedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
} as unknown as KnowledgeItem;

function vector(marker = 0) {
  const values = new Array<number>(1024).fill(0);
  values[marker] = 1;
  return values;
}

function hit(
  chunkId: string,
  overrides: Partial<ChunkIndexHit> = {},
): ChunkIndexHit {
  return {
    chunkId,
    knowledgeItemId: ITEM_ID,
    knowledgeVersion: 1,
    content: `Nội dung ${chunkId}`,
    metadata: {},
    vectorScore: 0.9,
    lexicalScore: 0.8,
    ...overrides,
  };
}

function makeService(
  fault: 'none' | 'embedding' | 'dimension' | 'vector' = 'none',
) {
  const repo = {
    findApprovedItems: vi.fn().mockResolvedValue([approvedItem]),
  } as unknown as KnowledgeRepository;
  const index = {
    vectorSearch: vi.fn(async (input: { vector: number[] }) => {
      if (fault === 'vector') throw new Error('vector offline');
      if (input.vector[1] === 1) return [];
      return [hit('vector-a'), hit('vector-b')];
    }),
    lexicalSearch: vi.fn(async (input: { query: string }) =>
      input.query.includes('lexical') || input.query.includes('hybrid')
        ? [hit('lexical-b'), hit('lexical-a')]
        : [],
    ),
  } as unknown as KnowledgeChunkIndexPort;
  const embedding = {
    embed: vi.fn(
      async (input: { texts: string[] }): Promise<EmbeddingResult> => {
        if (fault === 'embedding') throw new Error('offline');
        const dimension = fault === 'dimension' ? 512 : 1024;
        const marker = input.texts[0]?.includes('lexical') ? 1 : 0;
        return {
          vectors: input.texts.map(() => vector(marker).slice(0, dimension)),
          descriptor: {
            provider: 'test',
            model: 'test-embed',
            dimension,
            inputType: 'query',
            normalized: true,
            version: '1',
          },
        };
      },
    ),
  } as unknown as EmbeddingPort;
  const reranker = {
    rerank: vi.fn(async () => ({ scores: [0.9, 0.1], indices: [0, 1] })),
  } as unknown as RerankerPort;
  return new KnowledgeSearchService(repo, index, embedding, reranker);
}

describe('RAG hybrid retrieval eval (#75)', () => {
  it('evaluates hybrid/vector/lexical/fallback paths with diagnostics', async () => {
    const cases: Array<{
      id: string;
      question: string;
      fault?: 'none' | 'embedding' | 'dimension' | 'vector';
      mode: string;
      reason?: string;
    }> = [
      { id: 'hybrid-1', question: 'hybrid sâu tơ', mode: 'hybrid' },
      { id: 'hybrid-2', question: 'hybrid cải ngọt', mode: 'hybrid' },
      { id: 'lexical-1', question: 'lexical sâu tơ', mode: 'lexical' },
      { id: 'lexical-2', question: 'lexical tưới nước', mode: 'lexical' },
      {
        id: 'fallback-embed',
        question: 'offline hỏi gì đó',
        fault: 'embedding',
        mode: 'fallback',
        reason: 'EMBEDDING_UNAVAILABLE',
      },
      {
        id: 'fallback-dim',
        question: 'dimension sai',
        fault: 'dimension',
        mode: 'fallback',
        reason: 'EMBEDDING_SPACE_MISMATCH',
      },
      {
        id: 'fallback-vector',
        question: 'vector lỗi',
        fault: 'vector',
        mode: 'fallback',
        reason: 'VECTOR_ERROR',
      },
      { id: 'grounded-1', question: 'sâu tơ trên cải', mode: 'vector' },
    ];
    let passed = 0;
    for (const testCase of cases) {
      const service = makeService(testCase.fault ?? 'none');
      const result = await service.search({
        question: testCase.question,
        regionCode: '01',
      });
      const ok =
        result.retrievalMode === testCase.mode &&
        (!testCase.reason || result.fallbackReason === testCase.reason) &&
        Boolean(result.diagnostics);
      if (!ok) {
        console.error(
          'hybrid eval fail',
          testCase.id,
          result.retrievalMode,
          result.fallbackReason,
        );
      }
      expect(result.retrievalMode).toBe(testCase.mode);
      if (testCase.reason) expect(result.fallbackReason).toBe(testCase.reason);
      expect(result.diagnostics).toBeDefined();
      if (ok) passed += 1;
    }
    console.log(`rag_hybrid_eval cases=${cases.length} passed=${passed}`);
    expect(passed).toBe(cases.length);
  });
});
