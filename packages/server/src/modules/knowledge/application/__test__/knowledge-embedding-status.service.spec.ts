import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import type { AiRoutingConfigService } from '../../../ai-gateway/infrastructure/config/ai-routing.config.js';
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
    knowledgeItem: { count: vi.fn().mockResolvedValue(2) },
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
});
