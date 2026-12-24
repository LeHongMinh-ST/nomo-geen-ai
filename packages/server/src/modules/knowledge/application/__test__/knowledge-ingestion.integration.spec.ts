import { ConfigService } from '@nestjs/config';
import { type KnowledgeItem, Prisma, PrismaClient } from '@prisma/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type {
  EmbeddingPort,
  RerankerPort,
} from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type { AiRoutingConfigService } from '../../../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import type { Clock } from '../../../../shared/clock/clock.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { OutboxDispatcher } from '../../../../shared/outbox/outbox.dispatcher.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { OutboxHandlers } from '../../../../shared/outbox/outbox-handlers.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../../domain/knowledge.events.js';
import { DEFAULT_KNOWLEDGE_CHUNKER_POLICY } from '../../domain/knowledge-chunker.js';
import { PrismaKnowledgeRepository } from '../../infrastructure/prisma-knowledge.repository.js';
import { PrismaKnowledgeChunkIndex } from '../../infrastructure/prisma-knowledge-chunk.index.js';
import { PrismaKnowledgeIngestionStateRepository } from '../../infrastructure/prisma-knowledge-ingestion-state.repository.js';
import { KnowledgeService } from '../knowledge.service.js';
import { KnowledgeAuditService } from '../knowledge-audit.service.js';
import { KnowledgeChunkService } from '../knowledge-chunk.service.js';
import { KnowledgeEmbeddingStatusService } from '../knowledge-embedding-status.service.js';
import { KnowledgeIngestionHandler } from '../knowledge-ingestion.handler.js';
import { KnowledgeIngestionService } from '../knowledge-ingestion.service.js';
import { KnowledgeReindexService } from '../knowledge-reindex.service.js';
import { KnowledgeSearchService } from '../knowledge-search.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

const AUTHOR_ID = '01900000-0000-7000-8000-000000000101';
const REVIEWER_ID = '01900000-0000-7000-8000-000000000102';
const CLOCK: Clock = { now: () => new Date('2026-12-21T00:00:00.000Z') };

const descriptorA = {
  provider: 'voyage',
  model: 'voyage-3',
  dimension: 1024,
  inputType: 'document' as const,
  normalized: true,
  version: '1',
};

const descriptorB = {
  provider: 'voyage',
  model: 'voyage-4',
  dimension: 1024,
  inputType: 'document' as const,
  normalized: true,
  version: '1',
};

function unitVector(): number[] {
  const values = new Array<number>(1024).fill(0);
  values[0] = 1;
  return values;
}

function makeRouting(getModel: () => string): AiRoutingConfigService {
  return {
    get routing() {
      return {
        providers: [
          {
            id: 'embed',
            kind: 'voyage',
            model: getModel(),
            capabilities: ['embedding.document', 'embedding.query'],
            embedding: {
              dimension: 1024,
              normalized: true,
              inputTypeAware: true,
              version: '1',
            },
          },
        ],
        routes: {
          'rag.embed.documents': { primary: 'embed' },
          'rag.embed.queries': { primary: 'embed' },
        },
      };
    },
  } as unknown as AiRoutingConfigService;
}

describeDb('Knowledge ingestion durable pipeline integration (#72)', () => {
  let rawClient: PrismaClient;
  let prisma: PrismaService;
  let outbox: OutboxService;
  let repo: PrismaKnowledgeRepository;
  let stateRepo: PrismaKnowledgeIngestionStateRepository;
  let index: PrismaKnowledgeChunkIndex;
  let config: ConfigService;
  let createdIds: string[] = [];

  beforeAll(async () => {
    rawClient = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await rawClient.$connect();
    prisma = rawClient as unknown as PrismaService;
    config = new ConfigService({
      OUTBOX_WORKER_ENABLED: false,
      OUTBOX_MAX_ATTEMPTS: 4,
      OUTBOX_CONCURRENCY: 1,
      VECTOR_STORE: 'pgvector',
      RAG_EMBED_MIN_INTERVAL_MS: 0,
      RAG_INGEST_LOCK_MS: 300_000,
    });
    outbox = new OutboxService();
    repo = new PrismaKnowledgeRepository(prisma, outbox);
    stateRepo = new PrismaKnowledgeIngestionStateRepository(prisma);
    index = new PrismaKnowledgeChunkIndex(prisma);
  });

  afterAll(async () => {
    await rawClient.$disconnect();
  });

  afterEach(async () => {
    if (createdIds.length > 0) {
      await rawClient.knowledgeChunk.deleteMany({
        where: { knowledgeItemId: { in: createdIds } },
      });
      await rawClient.outboxEvent.deleteMany({
        where: { aggregateId: { in: createdIds } },
      });
      await rawClient.knowledgeItem.deleteMany({
        where: { id: { in: createdIds } },
      });
    }
    createdIds = [];
    await rawClient.knowledgeAuditLog.deleteMany({
      where: { actorId: REVIEWER_ID },
    });
  });

  async function createItem(input: {
    status?: 'DRAFT' | 'REVIEW' | 'APPROVED';
    version?: number;
    supersedesId?: string | null;
    title?: string;
    content?: unknown[];
  }): Promise<KnowledgeItem> {
    const id = uuidv7();
    createdIds.push(id);
    return rawClient.knowledgeItem.create({
      data: {
        id,
        kind: 'GUIDE',
        title: input.title ?? `Tài liệu ${id.slice(-6)}`,
        summary: 'Tóm tắt tri thức kiểm thử.',
        content: (input.content ?? [
          {
            type: 'paragraph',
            text: `Kiểm tra mặt dưới lá vào sáng sớm ${id}.`,
          },
        ]) as Prisma.InputJsonValue,
        scope: { all: true },
        sources: [{ title: 'Nguồn kiểm thử' }],
        status: input.status ?? 'REVIEW',
        version: input.version ?? 1,
        supersedesId: input.supersedesId ?? null,
        authorId: AUTHOR_ID,
      },
    });
  }

  function makeEmbedding(
    getDescriptor: () => {
      provider: string;
      model: string;
      dimension: number;
      normalized: boolean;
      version: string;
    },
    options: {
      failWhen?: (input: { texts: string[]; purpose: string }) => string | null;
    } = {},
  ): EmbeddingPort {
    return {
      embed: vi.fn(
        async (input: { texts: string[]; purpose: 'document' | 'query' }) => {
          const failure = options.failWhen?.(input);
          if (failure) {
            throw Object.assign(new Error(failure), { code: failure });
          }
          const base = getDescriptor();
          return {
            vectors: input.texts.map(() => unitVector()),
            descriptor: {
              ...base,
              inputType: input.purpose === 'query' ? 'query' : 'document',
            },
          };
        },
      ),
    } as unknown as EmbeddingPort;
  }

  function scopedDispatcherPrisma(): PrismaService {
    const scoped = new Proxy(prisma, {
      get(target, prop, receiver) {
        if (prop !== 'outboxEvent') {
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return new Proxy(target.outboxEvent, {
          get(delegate, method, delegateReceiver) {
            const value = Reflect.get(delegate, method, delegateReceiver);
            if (typeof value !== 'function') return value;
            if (method === 'findMany' || method === 'updateMany') {
              return (args: Record<string, unknown> = {}) => {
                const where = (args.where ?? {}) as Record<string, unknown>;
                return value.call(delegate, {
                  ...args,
                  where: {
                    ...where,
                    type: KNOWLEDGE_INGESTION_EVENT,
                    aggregateId: { in: createdIds },
                  },
                });
              };
            }
            return value.bind(delegate);
          },
        });
      },
    });
    return scoped as unknown as PrismaService;
  }

  function buildServices(embedding: EmbeddingPort) {
    const chunks = new KnowledgeChunkService(repo, index, CLOCK);
    const ingestion = new KnowledgeIngestionService(
      embedding,
      chunks,
      CLOCK,
      stateRepo,
      config,
    );
    const knowledge = new KnowledgeService(repo, {} as never, ingestion);
    const localHandlers = new OutboxHandlers();
    new KnowledgeIngestionHandler(
      localHandlers,
      ingestion,
      repo,
      CLOCK,
    ).onModuleInit();
    const localDispatcher = new OutboxDispatcher(
      scopedDispatcherPrisma(),
      localHandlers,
      config,
    );
    return { chunks, ingestion, knowledge, dispatcher: localDispatcher };
  }

  it('approve failure keeps APPROVED + FAILED state/no chunks; outbox retry reaches EMBEDDED', async () => {
    let fail = true;
    const embedding = makeEmbedding(() => descriptorA, {
      failWhen: () => (fail ? 'AI_TIMEOUT' : null),
    });
    const services = buildServices(embedding);
    const item = await createItem({ status: 'REVIEW' });

    const approved = await services.knowledge.approveItem(REVIEWER_ID, item.id);
    expect(approved.item.status).toBe('APPROVED');
    expect(approved.ingestionQueued).toBe(true);
    expect(approved.embedding).toEqual({
      ingested: false,
      chunks: 0,
      reason: 'QUEUED',
    });
    let state = await stateRepo.find(item.id, 1);
    expect(state?.status).toBe('PENDING');
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: item.id, isActive: true },
      }),
    ).toBe(0);

    await services.dispatcher.processBatch();
    state = await stateRepo.find(item.id, 1);
    expect(state).toMatchObject({
      status: 'FAILED',
      attempts: 1,
      lastError: 'AI_TIMEOUT',
    });
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: item.id, isActive: true },
      }),
    ).toBe(0);
    expect(
      (
        await rawClient.knowledgeItem.findUniqueOrThrow({
          where: { id: item.id },
        })
      ).status,
    ).toBe('APPROVED');
    const statusService = new KnowledgeEmbeddingStatusService(
      prisma,
      makeRouting(() => descriptorA.model),
      config,
      index,
      CLOCK,
    );
    await expect(statusService.getItemStatus(item.id)).resolves.toMatchObject({
      status: 'FAILED',
      attempts: 1,
      lastError: 'AI_TIMEOUT',
      chunks: 0,
      chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
    });
    const failedEvent = await rawClient.outboxEvent.findFirstOrThrow({
      where: { aggregateId: item.id, type: KNOWLEDGE_INGESTION_EVENT },
    });
    expect(failedEvent).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      lastError: 'AI_TIMEOUT',
    });

    fail = false;
    await rawClient.outboxEvent.update({
      where: { id: failedEvent.id },
      data: { availableAt: new Date(CLOCK.now().getTime() - 1_000) },
    });
    await services.dispatcher.processBatch();
    state = await stateRepo.find(item.id, 1);
    expect(state).toMatchObject({
      status: 'EMBEDDED',
      attempts: 2,
      lastError: null,
      chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
    });
    expect(state?.embeddingDescriptor).toMatchObject(descriptorA);
    expect(state?.embeddedAt).toBeInstanceOf(Date);
    const active = await rawClient.knowledgeChunk.findMany({
      where: { knowledgeItemId: item.id, isActive: true },
    });
    expect(active.length).toBeGreaterThan(0);
    expect(
      active.every(
        (chunk) =>
          chunk.embeddingDescriptor &&
          typeof chunk.embeddingDescriptor === 'object' &&
          (chunk.embeddingDescriptor as { model?: string }).model ===
            descriptorA.model,
      ),
    ).toBe(true);
    const doneEvent = await rawClient.outboxEvent.findUniqueOrThrow({
      where: { id: failedEvent.id },
    });
    expect(doneEvent.status).toBe('DONE');
    await expect(statusService.getItemStatus(item.id)).resolves.toMatchObject({
      status: 'EMBEDDED',
      attempts: 2,
      lastError: null,
      chunks: active.length,
      embeddingDescriptor: expect.objectContaining({
        model: descriptorA.model,
      }),
      embeddedAt: expect.any(String),
    });

    const replay = await services.ingestion.ingestApprovedItemStrict(
      approved.item,
    );
    expect(replay).toMatchObject({
      ingested: false,
      chunks: 0,
      reason: 'ALREADY_EMBEDDED',
    });
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: item.id, isActive: true },
      }),
    ).toBe(active.length);
  });

  it('reindex supports dry-run, idempotent rerun, failure resume, force and descriptor rotation', async () => {
    let currentDescriptor = descriptorA;
    let failOn: string | null = null;
    const embedding = makeEmbedding(() => currentDescriptor, {
      failWhen: (input) =>
        failOn && input.texts.some((text) => text.includes(failOn))
          ? 'AI_PROVIDER_UNAVAILABLE'
          : null,
    });
    const services = buildServices(embedding);
    let routingModel = currentDescriptor.model;
    const routing = makeRouting(() => routingModel);
    const reindex = new KnowledgeReindexService(
      repo,
      services.ingestion,
      index,
      CLOCK,
      stateRepo,
      routing,
    );

    const okItem = await createItem({
      status: 'APPROVED',
      content: [
        { type: 'paragraph', text: 'Nội dung A cần được reindex đầy đủ.' },
      ],
    });
    const failItem = await createItem({
      status: 'APPROVED',
      title: 'FAIL_ONCE tài liệu lỗi tạm thời',
      content: [
        { type: 'paragraph', text: 'FAIL_ONCE nội dung lỗi tạm thời.' },
      ],
    });
    const ids = [okItem.id, failItem.id];

    const dry = await reindex.run({ dryRun: true, itemIds: ids });
    expect(dry).toMatchObject({
      dryRun: true,
      total: 2,
      embedded: 0,
      failed: 0,
      chunks: expect.any(Number),
    });
    expect(dry.items.every((item) => item.status === 'would_embed')).toBe(true);
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: { in: ids } },
      }),
    ).toBe(0);
    expect(await stateRepo.find(okItem.id, 1)).toBeNull();
    expect(await stateRepo.find(failItem.id, 1)).toBeNull();

    failOn = 'FAIL_ONCE';
    const first = await reindex.run({ itemIds: ids, batchSize: 1 });
    expect(first).toMatchObject({
      total: 2,
      embedded: 1,
      skipped: 0,
      failed: 1,
    });
    expect((await stateRepo.find(okItem.id, 1))?.status).toBe('EMBEDDED');
    expect(await stateRepo.find(failItem.id, 1)).toMatchObject({
      status: 'FAILED',
      lastError: 'AI_PROVIDER_UNAVAILABLE',
    });
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: failItem.id, isActive: true },
      }),
    ).toBe(0);
    const okActiveAfterFirst = await rawClient.knowledgeChunk.count({
      where: { knowledgeItemId: okItem.id, isActive: true },
    });
    expect(okActiveAfterFirst).toBeGreaterThan(0);

    failOn = null;
    const resumed = await reindex.run({ itemIds: ids, batchSize: 1 });
    expect(resumed).toMatchObject({
      total: 2,
      embedded: 1,
      skipped: 1,
      failed: 0,
    });
    expect((await stateRepo.find(failItem.id, 1))?.status).toBe('EMBEDDED');
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: okItem.id, isActive: true },
      }),
    ).toBe(okActiveAfterFirst);

    const idempotent = await reindex.run({ itemIds: ids });
    expect(idempotent).toMatchObject({
      embedded: 0,
      skipped: 2,
      failed: 0,
    });
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: { in: ids }, isActive: true },
      }),
    ).toBe(
      okActiveAfterFirst +
        (await rawClient.knowledgeChunk.count({
          where: { knowledgeItemId: failItem.id, isActive: true },
        })),
    );
    const activeIndexes = await rawClient.knowledgeChunk.findMany({
      where: { knowledgeItemId: { in: ids }, isActive: true },
      select: {
        knowledgeItemId: true,
        knowledgeVersion: true,
        chunkIndex: true,
      },
    });
    expect(
      new Set(
        activeIndexes.map(
          (row) =>
            `${row.knowledgeItemId}:${row.knowledgeVersion}:${row.chunkIndex}`,
        ),
      ).size,
    ).toBe(activeIndexes.length);

    const vector = unitVector();
    expect(
      await index.vectorSearch({
        vector,
        descriptor: descriptorA,
        knowledgeItemIds: ids,
        limit: 10,
      }),
    ).not.toHaveLength(0);
    expect(
      await index.vectorSearch({
        vector,
        descriptor: descriptorB,
        knowledgeItemIds: ids,
        limit: 10,
      }),
    ).toHaveLength(0);

    // Change configured model/descriptor: search must not mix spaces.
    currentDescriptor = descriptorB;
    routingModel = descriptorB.model;
    const reranker = {
      rerank: vi.fn().mockRejectedValue(new Error('not configured')),
    } as unknown as RerankerPort;
    const search = new KnowledgeSearchService(
      repo,
      index,
      embedding,
      reranker,
      CLOCK,
    );
    const queryEmbedding = await embedding.embed({
      texts: ['Nội dung A cần được reindex đầy đủ.'],
      purpose: 'query',
    });
    expect(queryEmbedding.descriptor.model).toBe(descriptorB.model);
    const mixed = await search.search({
      question: 'Nội dung A cần được reindex đầy đủ.',
      limit: 5,
    });
    expect(mixed.diagnostics?.vectorHits).toBe(0);
    expect(mixed.retrievalMode).toBe('lexical');

    const oldActive = await rawClient.knowledgeChunk.count({
      where: { knowledgeItemId: { in: ids }, isActive: true },
    });
    const rotated = await reindex.run({ itemIds: ids });
    expect(rotated).toMatchObject({
      embedded: 2,
      skipped: 0,
      failed: 0,
    });
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: { in: ids }, isActive: true },
      }),
    ).toBe(oldActive);
    const rotatedActive = await rawClient.knowledgeChunk.findMany({
      where: { knowledgeItemId: { in: ids }, isActive: true },
    });
    expect(
      rotatedActive.every(
        (chunk) =>
          (chunk.embeddingDescriptor as { model?: string }).model ===
          descriptorB.model,
      ),
    ).toBe(true);
    expect(
      await rawClient.knowledgeChunk.count({
        where: {
          knowledgeItemId: { in: ids },
          isActive: true,
          NOT: {
            embeddingDescriptor: { path: ['model'], equals: descriptorB.model },
          },
        },
      }),
    ).toBe(0);
    expect(
      await index.vectorSearch({
        vector,
        descriptor: descriptorA,
        knowledgeItemIds: ids,
        limit: 10,
      }),
    ).toHaveLength(0);
    expect(
      await index.vectorSearch({
        vector,
        descriptor: descriptorB,
        knowledgeItemIds: ids,
        limit: 10,
      }),
    ).not.toHaveLength(0);

    const rotationIdempotent = await reindex.run({ itemIds: ids });
    expect(rotationIdempotent.skipped).toBe(2);

    const forced = await reindex.run({ itemIds: [okItem.id], force: true });
    expect(forced).toMatchObject({ embedded: 1, skipped: 0, failed: 0 });
    const forcedActive = await rawClient.knowledgeChunk.findMany({
      where: { knowledgeItemId: okItem.id, isActive: true },
    });
    expect(new Set(forcedActive.map((row) => row.chunkIndex)).size).toBe(
      forcedActive.length,
    );
  });

  it('new version approval retires old chunks/state; retire deactivates active chunks', async () => {
    const embedding = makeEmbedding(() => descriptorA);
    const services = buildServices(embedding);
    const v1 = await createItem({ status: 'REVIEW', version: 1 });
    await services.knowledge.approveItem(REVIEWER_ID, v1.id);
    await services.dispatcher.processBatch();
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: v1.id, isActive: true },
      }),
    ).toBeGreaterThan(0);

    const v2 = await createItem({
      status: 'REVIEW',
      version: 2,
      supersedesId: v1.id,
      content: [{ type: 'paragraph', text: 'Nội dung phiên bản 2.' }],
    });
    const approved = await services.knowledge.approveItem(REVIEWER_ID, v2.id);
    expect(approved.retiredId).toBe(v1.id);
    expect(
      (
        await rawClient.knowledgeItem.findUniqueOrThrow({
          where: { id: v1.id },
        })
      ).status,
    ).toBe('RETIRED');
    expect((await stateRepo.find(v1.id, 1))?.status).toBe('SKIPPED');
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: v1.id, isActive: true },
      }),
    ).toBe(0);
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: v1.id },
      }),
    ).toBeGreaterThan(0);
    expect((await stateRepo.find(v2.id, 2))?.status).toBe('PENDING');

    await services.dispatcher.processBatch();
    expect((await stateRepo.find(v2.id, 2))?.status).toBe('EMBEDDED');
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: v2.id, isActive: true },
      }),
    ).toBeGreaterThan(0);

    await services.knowledge.retireItem(v2.id);
    expect(
      (
        await rawClient.knowledgeItem.findUniqueOrThrow({
          where: { id: v2.id },
        })
      ).status,
    ).toBe('RETIRED');
    expect((await stateRepo.find(v2.id, 2))?.status).toBe('SKIPPED');
    expect(
      await rawClient.knowledgeChunk.count({
        where: { knowledgeItemId: v2.id, isActive: true },
      }),
    ).toBe(0);
  });

  it('records reindex audit metadata in KnowledgeAuditLog', async () => {
    const audit = new KnowledgeAuditService(prisma);
    await audit.record({
      action: 'EMBEDDING_REINDEX',
      actorId: REVIEWER_ID,
      actorRole: 'EDITOR',
      targetId: null,
      metadata: {
        jobId: '01900000-0000-7000-8000-000000000999',
        filters: { force: false, dryRun: true },
        summary: { total: 2, embedded: 0, skipped: 2, failed: 0, chunks: 0 },
      },
    });
    const row = await rawClient.knowledgeAuditLog.findFirstOrThrow({
      where: { actorId: REVIEWER_ID, action: 'EMBEDDING_REINDEX' },
      orderBy: { createdAt: 'desc' },
    });
    expect(row.metadata).toMatchObject({
      jobId: '01900000-0000-7000-8000-000000000999',
      summary: { total: 2, skipped: 2 },
    });
  });

  it('claims a per-item lock atomically and skips already embedded state', async () => {
    const item = await createItem({ status: 'APPROVED' });
    await stateRepo.ensure({
      knowledgeItemId: item.id,
      knowledgeVersion: 1,
      chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
    });
    const claimInput = {
      knowledgeItemId: item.id,
      knowledgeVersion: 1,
      chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
      leaseMs: 60_000,
    };
    const results = await Promise.all([
      stateRepo.claim(claimInput),
      stateRepo.claim(claimInput),
    ]);
    expect(results.sort()).toEqual(['CLAIMED', 'LOCKED']);
    await stateRepo.complete({
      knowledgeItemId: item.id,
      knowledgeVersion: 1,
      chunkerVersion: DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
      embeddingDescriptor: descriptorA,
      embeddedAt: new Date('2026-12-21T00:00:00.000Z'),
    });
    expect(await stateRepo.claim(claimInput)).toBe('ALREADY_EMBEDDED');
    expect(await stateRepo.claim({ ...claimInput, allowEmbedded: true })).toBe(
      'CLAIMED',
    );
  });
});
