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

const ITEM_A = '01900000-0000-7000-8000-000000000201';
const ITEM_B = '01900000-0000-7000-8000-000000000202';

interface TestChunkRow {
  knowledgeItemId: string;
  knowledgeVersion: number;
  chunkIndex: number;
  content: string;
  contentHash: string;
  embedding: string;
  embeddingDescriptor: string;
  metadata: string;
}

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

function chunkRow(overrides: Partial<TestChunkRow> = {}): TestChunkRow {
  return {
    knowledgeItemId: ITEM_A,
    knowledgeVersion: 1,
    chunkIndex: 0,
    content: 'Cải ngọt cần tưới sáng sớm.',
    contentHash: 'a'.repeat(64),
    embedding: JSON.stringify(vector()),
    embeddingDescriptor: JSON.stringify(descriptor),
    metadata: JSON.stringify({ chunkerVersion: '2026.12.2' }),
    ...overrides,
  };
}

function makePrisma(rows: TestChunkRow[] = [chunkRow()]) {
  const executeRaw = vi.fn().mockResolvedValue(1);
  const queryRaw = vi.fn(
    async (strings: TemplateStringsArray): Promise<unknown[]> => {
      const sql = strings.join(' ');
      if (sql.includes('SELECT DISTINCT')) {
        const keys = new Map<
          string,
          { knowledgeItemId: string; knowledgeVersion: number }
        >();
        for (const row of rows) {
          keys.set(`${row.knowledgeItemId}:${row.knowledgeVersion}`, {
            knowledgeItemId: row.knowledgeItemId,
            knowledgeVersion: row.knowledgeVersion,
          });
        }
        return [...keys.values()];
      }
      return rows;
    },
  );
  return {
    prisma: {
      $executeRaw: executeRaw,
      $queryRaw: queryRaw,
      $transaction: vi.fn(),
    } as unknown as PrismaService,
    executeRaw,
    queryRaw,
  };
}

function makeAdapter(prisma = makePrisma().prisma) {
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
  it('fails fast when VECTOR_STORE=qdrant lacks QDRANT_URL', () => {
    let thrown: unknown;
    try {
      new QdrantKnowledgeChunkIndex(
        makePrisma().prisma,
        new ConfigService({ VECTOR_STORE: 'qdrant' }),
      );
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: 'QDRANT_NOT_CONFIGURED',
      httpStatus: 503,
    });
  });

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
                knowledgeItemId: ITEM_A,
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
      knowledgeItemIds: [ITEM_A],
      limit: 5,
    });
    expect(hits[0]).toMatchObject({
      chunkId: 'point-1',
      knowledgeItemId: ITEM_A,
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

  it('deactivates item chunks in Postgres and deletes Qdrant points by item filter', async () => {
    const db = makePrisma();
    const fetchMock = vi.fn().mockResolvedValue(response({ result: true }));
    vi.stubGlobal('fetch', fetchMock);
    const adapter = makeAdapter(db.prisma);
    await adapter.deactivateItem(ITEM_A);
    expect(db.executeRaw).toHaveBeenCalledTimes(1);
    expect(db.executeRaw.mock.calls[0]).toContain(ITEM_A);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://qdrant.test/collections/knowledge_chunks',
    );
    const deleteCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith('/points/delete?wait=true'),
    );
    expect(deleteCall?.[0]).toBe(
      'http://qdrant.test/collections/knowledge_chunks/points/delete?wait=true',
    );
    expect(JSON.parse(String(deleteCall?.[1]?.body))).toEqual({
      filter: {
        must: [{ key: 'knowledgeItemId', match: { value: ITEM_A } }],
      },
    });
  });

  it('syncs active relational chunks to Qdrant and supports dry-run', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response({
        result: { config: { params: { vectors: { size: 1024 } } } },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const db = makePrisma();
    const adapter = makeAdapter(db.prisma);
    const dry = await adapter.syncFromRelational({ dryRun: true });
    expect(dry).toEqual({
      items: 1,
      chunks: 1,
      dryRun: true,
      done: true,
      nextCursor: null,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const real = await adapter.syncFromRelational();
    expect(real).toEqual({
      items: 1,
      chunks: 1,
      dryRun: false,
      done: true,
      nextCursor: null,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://qdrant.test/collections/knowledge_chunks/points?wait=true',
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('resumes sync by cursor with complete items and idempotent point ids', async () => {
    const chunkA0 = chunkRow({ chunkIndex: 0, content: 'A0' });
    const chunkA1 = chunkRow({
      chunkIndex: 1,
      content: 'A1',
      contentHash: 'b'.repeat(64),
    });
    const chunkB0 = chunkRow({
      knowledgeItemId: ITEM_B,
      chunkIndex: 0,
      content: 'B0',
      contentHash: 'c'.repeat(64),
    });
    const queryRaw = vi
      .fn()
      .mockResolvedValueOnce([
        { knowledgeItemId: ITEM_A, knowledgeVersion: 1 },
        { knowledgeItemId: ITEM_B, knowledgeVersion: 1 },
      ])
      .mockResolvedValueOnce([chunkA0, chunkA1])
      .mockResolvedValueOnce([
        { knowledgeItemId: ITEM_A, knowledgeVersion: 1 },
        { knowledgeItemId: ITEM_B, knowledgeVersion: 1 },
      ])
      .mockResolvedValueOnce([chunkA0, chunkA1])
      .mockResolvedValueOnce([{ knowledgeItemId: ITEM_B, knowledgeVersion: 1 }])
      .mockResolvedValueOnce([chunkB0]);
    const prisma = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: queryRaw,
      $transaction: vi.fn(),
    } as unknown as PrismaService;
    const fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.endsWith('/collections/knowledge_chunks')) {
        return response({
          result: { config: { params: { vectors: { size: 1024 } } } },
        });
      }
      return response({ result: true });
    });
    vi.stubGlobal('fetch', fetchMock);
    const adapter = makeAdapter(prisma);

    const first = await adapter.syncFromRelational({ limit: 1 });
    expect(first).toMatchObject({
      items: 1,
      chunks: 2,
      dryRun: false,
      done: false,
    });
    expect(first.nextCursor).toEqual(expect.any(String));

    const rerun = await adapter.syncFromRelational({ limit: 1 });
    expect(rerun).toEqual(first);

    const second = await adapter.syncFromRelational({
      limit: 1,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second).toEqual({
      items: 1,
      chunks: 1,
      dryRun: false,
      done: true,
      nextCursor: null,
    });

    const page2KeysCall = queryRaw.mock.calls[4];
    expect(page2KeysCall?.[1]).toBe(ITEM_A);
    expect(page2KeysCall?.[3]).toBe(1);
    expect(page2KeysCall?.[4]).toBe(2);

    const putCalls = fetchMock.mock.calls.filter((call) =>
      String(call[0]).endsWith('/points?wait=true'),
    );
    expect(putCalls).toHaveLength(3);
    const putIds = putCalls.map((call) => {
      const body = JSON.parse(String(call[1]?.body)) as {
        points: Array<{ id: string; payload: { knowledgeItemId: string } }>;
      };
      return {
        ids: body.points.map((point) => point.id),
        items: body.points.map((point) => point.payload.knowledgeItemId),
      };
    });
    expect(putIds[0]?.ids).toHaveLength(2);
    expect(putIds[1]?.ids).toEqual(putIds[0]?.ids);
    expect(putIds[0]?.items).toEqual([ITEM_A, ITEM_A]);
    expect(putIds[2]?.items).toEqual([ITEM_B]);
  });

  it('rejects an invalid sync cursor before querying Postgres or Qdrant', async () => {
    const db = makePrisma();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const adapter = makeAdapter(db.prisma);
    await expect(
      adapter.syncFromRelational({ cursor: 'not-a-cursor' }),
    ).rejects.toMatchObject({
      code: 'QDRANT_SYNC_CURSOR_INVALID',
      httpStatus: 400,
    });
    expect(db.queryRaw).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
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
        async (
          input:
            | ((client: typeof tx) => Promise<unknown>)
            | Array<Promise<unknown>>,
        ) => (typeof input === 'function' ? input(tx) : Promise.all(input)),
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
      knowledgeItemId: ITEM_A,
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
      knowledgeItemId: ITEM_A,
      knowledgeVersion: 1,
      descriptorModel: 'voyage-3',
      isActive: true,
    });
    const deleteCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith('/points/delete?wait=true'),
    );
    const deleteBody = JSON.parse(String(deleteCall?.[1]?.body)) as {
      filter: {
        must: Array<{ key: string; match: { value: unknown } }>;
        must_not: Array<{ has_id: string[] }>;
      };
    };
    expect(deleteBody.filter.must).toEqual([
      { key: 'knowledgeItemId', match: { value: ITEM_A } },
      { key: 'knowledgeVersion', match: { value: 1 } },
    ]);
    expect(deleteBody.filter.must_not[0]?.has_id).toHaveLength(1);
  });
});
