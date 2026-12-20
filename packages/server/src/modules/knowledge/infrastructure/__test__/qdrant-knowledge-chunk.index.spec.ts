import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import { QdrantKnowledgeChunkIndex } from '../qdrant-knowledge-chunk.index.js';

const descriptor = {
  provider: 'voyage',
  model: 'voyage-3',
  dimension: 1024,
  inputType: 'document' as const,
  normalized: true,
  version: '1',
};

function vector() {
  const values = new Array<number>(1024).fill(0);
  values[0] = 1;
  return values;
}

function response(body: unknown = {}, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function makePrisma() {
  const queryRaw = vi.fn().mockResolvedValue([
    {
      knowledgeItemId: '01900000-0000-7000-8000-000000000201',
      knowledgeVersion: 1,
      chunkIndex: 0,
      content: 'Cải ngọt cần tưới sáng sớm.',
      contentHash: 'a'.repeat(64),
      embedding: JSON.stringify(vector()),
      embeddingDescriptor: JSON.stringify(descriptor),
      metadata: JSON.stringify({ chunkerVersion: '2026.12.2' }),
    },
  ]);
  return {
    $executeRaw: vi.fn().mockResolvedValue(1),
    $queryRaw: queryRaw,
    $transaction: vi.fn(),
  } as unknown as PrismaService;
}

function makeAdapter(prisma = makePrisma()) {
  return new QdrantKnowledgeChunkIndex(
    prisma,
    new ConfigService({
      QDRANT_URL: 'http://qdrant.test',
      QDRANT_COLLECTION: 'knowledge_chunks',
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('QdrantKnowledgeChunkIndex (#76)', () => {
  it('creates collection when absent and searches with descriptor/active filters', async () => {
    let collectionExists = false;
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/collections/knowledge_chunks') && method === 'GET') {
        if (!collectionExists) {
          return response({}, 404);
        }
        return response({
          result: { config: { params: { vectors: { size: 1024 } } } },
        });
      }
      if (url.endsWith('/collections/knowledge_chunks') && method === 'PUT') {
        collectionExists = true;
        return response({ result: true });
      }
      if (url.includes('/index') && method === 'PUT') {
        return response({ result: true });
      }
      if (url.endsWith('/points/search') && method === 'POST') {
        return response({
          result: [
            {
              id: 'point-1',
              score: 0.92,
              payload: {
                knowledgeItemId: '01900000-0000-7000-8000-000000000201',
                knowledgeVersion: 1,
                content: 'Cải ngọt cần tưới sáng sớm.',
                metadata: { chunkerVersion: '2026.12.2' },
              },
            },
          ],
        });
      }
      return response({ result: true });
    });
    vi.stubGlobal('fetch', fetchMock);
    const adapter = makeAdapter();
    const hits = await adapter.vectorSearch({
      vector: vector(),
      descriptor,
      knowledgeItemIds: ['01900000-0000-7000-8000-000000000201'],
      limit: 5,
    });
    expect(hits[0]).toMatchObject({
      chunkId: 'point-1',
      knowledgeItemId: '01900000-0000-7000-8000-000000000201',
      vectorScore: 0.92,
    });
    const searchCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith('/points/search'),
    );
    expect(searchCall?.[0]).toBe(
      'http://qdrant.test/collections/knowledge_chunks/points/search',
    );
    const body = JSON.parse(String(searchCall?.[1]?.body)) as {
      filter: {
        must: Array<{ key: string; match: { value?: unknown; any?: unknown } }>;
      };
    };
    expect(body.filter.must).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'knowledgeItemId' }),
        expect.objectContaining({ key: 'isActive', match: { value: true } }),
        expect.objectContaining({
          key: 'descriptorModel',
          match: { value: 'voyage-3' },
        }),
        expect.objectContaining({
          key: 'descriptorDimension',
          match: { value: 1024 },
        }),
      ]),
    );
  });

  it('syncs active relational chunks to Qdrant and supports dry-run', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response({
        result: { config: { params: { vectors: { size: 1024 } } } },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const prisma = makePrisma();
    const adapter = makeAdapter(prisma);
    const dry = await adapter.syncFromRelational({ dryRun: true });
    expect(dry).toEqual({ items: 1, chunks: 1, dryRun: true });
    expect(fetchMock).not.toHaveBeenCalled();

    const real = await adapter.syncFromRelational();
    expect(real).toEqual({ items: 1, chunks: 1, dryRun: false });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://qdrant.test/collections/knowledge_chunks/points?wait=true',
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('reports healthy collection size', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response({
          result: { config: { params: { vectors: { size: 1024 } } } },
        }),
      ),
    );
    const adapter = makeAdapter();
    await expect(adapter.healthCheck()).resolves.toMatchObject({ ok: true });
  });

  it('upserts points with payload/filter and deletes stale chunk ids for the item', async () => {
    const tx = { $executeRaw: vi.fn().mockResolvedValue(1) };
    const prisma = {
      $transaction: vi.fn(
        async (callback: (client: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: vi.fn(),
    } as unknown as PrismaService;
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/collections/knowledge_chunks') && method === 'GET') {
        return response({
          result: { config: { params: { vectors: { size: 1024 } } } },
        });
      }
      return response({ result: true });
    });
    vi.stubGlobal('fetch', fetchMock);
    const adapter = makeAdapter(prisma);
    await adapter.upsertChunks({
      knowledgeItemId: '01900000-0000-7000-8000-000000000201',
      knowledgeVersion: 1,
      descriptor,
      chunks: [
        {
          chunkIndex: 0,
          text: 'Cải ngọt cần tưới sáng sớm.',
          contentHash: 'b'.repeat(64),
          vector: vector(),
          metadata: { chunkerVersion: '2026.12.2' },
        },
      ],
    });
    const putCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith('/points?wait=true'),
    );
    expect(putCall).toBeDefined();
    const putBody = JSON.parse(String(putCall?.[1]?.body)) as {
      points: Array<{
        id: string;
        payload: Record<string, unknown>;
        vector: number[];
      }>;
    };
    expect(putBody.points[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(putBody.points[0]?.payload).toMatchObject({
      knowledgeItemId: '01900000-0000-7000-8000-000000000201',
      knowledgeVersion: 1,
      descriptorModel: 'voyage-3',
      isActive: true,
    });
    const deleteCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith('/points/delete?wait=true'),
    );
    const deleteBody = JSON.parse(String(deleteCall?.[1]?.body)) as {
      filter: { must_not: Array<{ has_id: string[] }> };
    };
    expect(deleteBody.filter.must_not[0]?.has_id).toHaveLength(1);
  });
});
