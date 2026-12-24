import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { AiRoutingConfigService } from '../../../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import { KnowledgeEmbeddingStatusService } from '../knowledge-embedding-status.service.js';

function routingConfig(withEmbedding: boolean): AiRoutingConfigService {
  return {
    routing: {
      providers: withEmbedding
        ? [
            {
              id: 'embed',
              kind: 'voyage',
              model: 'voyage-3',
              capabilities: ['embedding.document', 'embedding.query'],
              embedding: {
                dimension: 1024,
                normalized: true,
                inputTypeAware: true,
                version: '1',
              },
            },
          ]
        : [
            {
              id: 'primary',
              kind: 'local',
              model: 'local',
              capabilities: ['llm.answer'],
            },
          ],
      routes: withEmbedding
        ? {
            'rag.embed.documents': { primary: 'embed' },
            'rag.embed.queries': { primary: 'embed' },
          }
        : {},
    },
  } as unknown as AiRoutingConfigService;
}

function prismaMock(
  indexRows = [
    { indexname: 'KnowledgeChunk_embedding_hnsw_idx' },
    { indexname: 'KnowledgeChunk_content_fts_idx' },
    { indexname: 'KnowledgeChunk_normalizedContent_trgm_idx' },
  ],
) {
  const queryRaw = vi
    .fn()
    .mockResolvedValueOnce([
      {
        activeChunks: 3,
        vectorChunks: 2,
        itemsWithActiveChunks: 1,
        lastEmbeddedAt: new Date('2026-12-20T10:00:00.000Z'),
      },
    ])
    .mockResolvedValueOnce(indexRows);
  return {
    knowledgeItem: {
      count: vi.fn().mockResolvedValue(2),
      findMany: vi.fn().mockResolvedValue([]),
    },
    knowledgeIngestionState: {
      findMany: vi
        .fn()
        .mockResolvedValue([{ status: 'EMBEDDED' }, { status: 'FAILED' }]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    outboxEvent: {
      findFirst: vi.fn().mockResolvedValue({ lastError: 'AI_TIMEOUT' }),
    },
    $queryRaw: queryRaw,
  } as unknown as PrismaService;
}

describe('KnowledgeEmbeddingStatusService (#71/#75)', () => {
  it('reports configured provider, route and chunk/vector counts', async () => {
    const service = new KnowledgeEmbeddingStatusService(
      prismaMock(),
      routingConfig(true),
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
    );
    const status = await service.getStatus();
    expect(status).toMatchObject({
      configured: true,
      provider: 'embed',
      model: 'voyage-3',
      dimension: 1024,
      inputType: 'document',
      routePrimary: 'embed',
      approvedItems: 2,
      itemsWithActiveChunks: 1,
      itemsMissingChunks: 1,
      activeChunks: 3,
      vectorChunks: 2,
      lastEmbeddedAt: '2026-12-20T10:00:00.000Z',
      lastError: 'AI_TIMEOUT',
      ingestionStates: {
        PENDING: 0,
        INGESTING: 0,
        EMBEDDED: 1,
        FAILED: 1,
        SKIPPED: 0,
      },
    });
    expect(status.route).toEqual({
      documents: 'embed',
      queries: 'embed',
    });
  });

  it('returns configured=false with explicit reason when routes are missing', async () => {
    const service = new KnowledgeEmbeddingStatusService(
      prismaMock(),
      routingConfig(false),
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
    );
    const status = await service.getStatus();
    expect(status.configured).toBe(false);
    expect(status.reason).toBe('EMBEDDING_ROUTE_NOT_CONFIGURED');
    expect(status.routePrimary).toBeNull();
    expect(status.route).toEqual({});
  });

  it('reports inputType=none for openai-compatible embedding provider', async () => {
    const routing = {
      routing: {
        providers: [
          {
            id: 'embed',
            kind: 'openai-compatible',
            model: 'text-embedding-3-small',
            capabilities: ['embedding.document', 'embedding.query'],
            embedding: {
              dimension: 1024,
              normalized: true,
              inputTypeAware: false,
              version: '1',
            },
          },
        ],
        routes: {
          'rag.embed.documents': { primary: 'embed' },
          'rag.embed.queries': { primary: 'embed' },
        },
      },
    } as unknown as AiRoutingConfigService;
    const service = new KnowledgeEmbeddingStatusService(
      prismaMock(),
      routing,
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
    );
    await expect(service.getStatus()).resolves.toMatchObject({
      configured: true,
      provider: 'embed',
      model: 'text-embedding-3-small',
      dimension: 1024,
      inputType: 'none',
      routePrimary: 'embed',
    });
  });

  it('checks pgvector index health', async () => {
    const service = new KnowledgeEmbeddingStatusService(
      prismaMock(),
      routingConfig(true),
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
    );
    const health = await service.getHealth();
    expect(health.vectorStore).toBe('pgvector');
    expect(health.index).toMatchObject({
      ok: true,
      hnsw: true,
      fts: true,
      trgm: true,
    });
  });

  it('reports per-item status: FAILED after retry error, EMBEDDED after success', async () => {
    const baseItem = {
      id: '01900000-0000-7000-8000-000000000201',
      status: 'APPROVED',
      version: 1,
    };
    const failedPrisma = {
      knowledgeItem: { findUnique: vi.fn().mockResolvedValue(baseItem) },
      knowledgeIngestionState: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      outboxEvent: {
        findFirst: vi.fn().mockResolvedValue({
          status: 'PENDING',
          attempts: 2,
          lastError: 'AI_TIMEOUT',
        }),
      },
    } as unknown as PrismaService;
    const failedService = new KnowledgeEmbeddingStatusService(
      failedPrisma,
      routingConfig(true),
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
      {
        getActiveStatus: vi
          .fn()
          .mockResolvedValue({ chunks: 0, chunkerVersions: [] }),
      },
    );
    await expect(
      failedService.getItemStatus(baseItem.id),
    ).resolves.toMatchObject({
      status: 'FAILED',
      attempts: 2,
      lastError: 'AI_TIMEOUT',
    });

    const okPrisma = {
      knowledgeItem: { findUnique: vi.fn().mockResolvedValue(baseItem) },
      knowledgeIngestionState: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      outboxEvent: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ status: 'DONE', attempts: 0, lastError: null }),
      },
    } as unknown as PrismaService;
    const okService = new KnowledgeEmbeddingStatusService(
      okPrisma,
      routingConfig(true),
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
      {
        getActiveStatus: vi
          .fn()
          .mockResolvedValue({ chunks: 1, chunkerVersions: ['2026.12.2'] }),
      },
    );
    await expect(okService.getItemStatus(baseItem.id)).resolves.toMatchObject({
      status: 'EMBEDDED',
      chunks: 1,
      chunkerVersions: ['2026.12.2'],
    });
  });

  it('returns durable ingestion state fields, including failure reason and descriptor', async () => {
    const baseItem = {
      id: '01900000-0000-7000-8000-000000000201',
      status: 'APPROVED',
      version: 2,
      updatedAt: new Date('2026-12-21T01:00:00.000Z'),
    };
    const descriptor = {
      provider: 'voyage',
      model: 'voyage-3',
      dimension: 1024,
      inputType: 'document',
      normalized: true,
      version: '1',
    };
    const prisma = {
      knowledgeItem: { findUnique: vi.fn().mockResolvedValue(baseItem) },
      knowledgeIngestionState: {
        findUnique: vi.fn().mockResolvedValue({
          knowledgeItemId: baseItem.id,
          knowledgeVersion: 2,
          status: 'FAILED',
          attempts: 3,
          lastError: 'AI_TIMEOUT',
          chunkerVersion: '2026.12.2',
          embeddingDescriptor: descriptor,
          embeddedAt: null,
          updatedAt: new Date('2026-12-21T02:00:00.000Z'),
        }),
      },
      outboxEvent: { findFirst: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new KnowledgeEmbeddingStatusService(
      prisma,
      routingConfig(true),
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
      {
        getActiveStatus: vi
          .fn()
          .mockResolvedValue({ chunks: 0, chunkerVersions: [] }),
      },
    );
    const view = await service.getItemStatus(baseItem.id);
    expect(view).toMatchObject({
      status: 'FAILED',
      attempts: 3,
      lastError: 'AI_TIMEOUT',
      chunkerVersion: '2026.12.2',
      embeddingDescriptor: descriptor,
      embeddedAt: null,
      updatedAt: '2026-12-21T02:00:00.000Z',
    });
  });

  it('lists per-item status with aggregate counts', async () => {
    const items = [
      {
        id: '01900000-0000-7000-8000-000000000201',
        status: 'APPROVED',
        version: 1,
        updatedAt: new Date('2026-12-21T01:00:00.000Z'),
      },
      {
        id: '01900000-0000-7000-8000-000000000202',
        status: 'RETIRED',
        version: 1,
        updatedAt: new Date('2026-12-21T00:00:00.000Z'),
      },
    ];
    const prisma = {
      knowledgeItem: { findMany: vi.fn().mockResolvedValue(items) },
      knowledgeIngestionState: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      outboxEvent: { findFirst: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new KnowledgeEmbeddingStatusService(
      prisma,
      routingConfig(true),
      new ConfigService({ VECTOR_STORE: 'pgvector' }),
      {
        getActiveStatus: vi
          .fn()
          .mockResolvedValue({ chunks: 0, chunkerVersions: [] }),
      },
    );
    const list = await service.listItemStatuses(10);
    expect(list.total).toBe(2);
    expect(list.aggregate.SKIPPED).toBe(1);
    expect(list.items).toHaveLength(2);
  });
});
