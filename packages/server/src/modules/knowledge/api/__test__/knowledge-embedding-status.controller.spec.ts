import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../../../../shared/config/configure-app.js';
import {
  type AdminAuthTestDouble,
  createAdminAuthTestDouble,
  HOUSEHOLD_TEST_TOKEN,
  installAdminAuthHeaders,
} from '../../../../shared/testing/admin-auth-test.js';
import { KnowledgeService } from '../../application/knowledge.service.js';
import { KnowledgeAuditService } from '../../application/knowledge-audit.service.js';
import { KnowledgeChunkService } from '../../application/knowledge-chunk.service.js';
import { KnowledgeEmbeddingStatusService } from '../../application/knowledge-embedding-status.service.js';
import { KnowledgeImportService } from '../../application/knowledge-import.service.js';
import { KnowledgeReindexService } from '../../application/knowledge-reindex.service.js';
import { PestDiseaseService } from '../../application/pest-disease.service.js';
import { ProductCatalogService } from '../../application/product-catalog.service.js';
import { ReferenceCatalogService } from '../../application/reference-catalog.service.js';
import { UnansweredQuestionService } from '../../application/unanswered-question.service.js';
import { KNOWLEDGE_SEARCH_PORT } from '../../domain/knowledge-search.port.js';
import { KnowledgeController } from '../knowledge.controller.js';

const statusPayload = {
  configured: true,
  provider: 'embed',
  model: 'voyage-3',
  dimension: 1024,
  inputType: 'document' as const,
  routePrimary: 'embed',
  route: { documents: 'embed', queries: 'embed' },
  approvedItems: 2,
  itemsWithActiveChunks: 1,
  itemsMissingChunks: 1,
  activeChunks: 3,
  vectorChunks: 2,
  lastEmbeddedAt: '2026-12-20T10:00:00.000Z',
  lastError: null,
  ingestionStates: {
    PENDING: 0,
    INGESTING: 0,
    EMBEDDED: 1,
    FAILED: 1,
    SKIPPED: 0,
  },
};

const healthPayload = {
  vectorStore: 'pgvector',
  index: {
    ok: true,
    hnsw: true,
    fts: true,
    trgm: true,
  },
  status: statusPayload,
};

const reindexSummary = {
  dryRun: true,
  force: false,
  total: 1,
  processed: 0,
  embedded: 0,
  skipped: 1,
  failed: 0,
  chunks: 0,
  items: [
    {
      knowledgeItemId: '01900000-0000-7000-8000-000000000201',
      version: 1,
      status: 'skipped' as const,
      chunks: 0,
      reason: 'ALREADY_EMBEDDED',
    },
  ],
};

describe('KnowledgeController embeddings API (#72)', () => {
  let app: NestFastifyApplication;
  let auth: AdminAuthTestDouble;
  const getStatus = vi.fn();
  const getHealth = vi.fn();
  const listItemStatuses = vi.fn();
  const runReindex = vi.fn();
  const recordAudit = vi.fn();

  beforeEach(async () => {
    auth = createAdminAuthTestDouble();
    getStatus.mockReset().mockResolvedValue(statusPayload);
    getHealth.mockReset().mockResolvedValue(healthPayload);
    listItemStatuses.mockReset().mockResolvedValue({
      total: 1,
      aggregate: {
        PENDING: 1,
        INGESTING: 0,
        EMBEDDED: 0,
        FAILED: 0,
        SKIPPED: 0,
        NOT_APPROVED: 0,
      },
      items: [
        {
          knowledgeItemId: '01900000-0000-7000-8000-000000000201',
          version: 1,
          status: 'PENDING',
          chunks: 0,
          chunkerVersions: [],
          chunkerVersion: '2026.12.2',
          embeddingDescriptor: null,
          embeddedAt: null,
          updatedAt: '2026-12-21T00:00:00.000Z',
          attempts: 0,
          lastError: null,
          lastEventStatus: 'PENDING',
        },
      ],
    });
    runReindex.mockReset().mockResolvedValue(reindexSummary);
    recordAudit.mockReset().mockResolvedValue(undefined);
    const moduleRef = await Test.createTestingModule({
      controllers: [KnowledgeController],
      providers: [
        { provide: KnowledgeService, useValue: {} },
        { provide: KnowledgeChunkService, useValue: {} },
        { provide: PestDiseaseService, useValue: {} },
        { provide: ReferenceCatalogService, useValue: {} },
        { provide: ProductCatalogService, useValue: {} },
        { provide: UnansweredQuestionService, useValue: {} },
        { provide: KnowledgeImportService, useValue: {} },
        {
          provide: KnowledgeEmbeddingStatusService,
          useValue: {
            getStatus,
            getHealth,
            getItemStatus: vi.fn(),
            listItemStatuses,
          },
        },
        { provide: KnowledgeReindexService, useValue: { run: runReindex } },
        { provide: KnowledgeAuditService, useValue: { record: recordAudit } },
        { provide: KNOWLEDGE_SEARCH_PORT, useValue: { search: vi.fn() } },
        ...auth.providers,
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    const fastify = app.getHttpAdapter().getInstance();
    installAdminAuthHeaders(fastify);
    await app.init();
    await fastify.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns embedding status for EDITOR and ADMIN, rejects household token', async () => {
    const editor = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/status',
    });
    expect(editor.statusCode).toBe(200);
    expect(JSON.parse(editor.body)).toEqual(statusPayload);
    expect(getStatus).toHaveBeenCalledTimes(1);

    auth.state.role = 'ADMIN';
    const admin = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/status',
    });
    expect(admin.statusCode).toBe(200);
    expect(JSON.parse(admin.body)).toMatchObject({
      configured: true,
      provider: 'embed',
      routePrimary: 'embed',
    });

    const farmer = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/status',
      headers: { authorization: `Bearer ${HOUSEHOLD_TEST_TOKEN}` },
    });
    expect(farmer.statusCode).toBe(401);
    expect(JSON.parse(farmer.body)).toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(getStatus).toHaveBeenCalledTimes(2);
  });

  it('checks index health for EDITOR and ADMIN, rejects household token', async () => {
    const editor = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/health',
    });
    expect(editor.statusCode).toBe(200);
    expect(JSON.parse(editor.body)).toEqual(healthPayload);
    expect(getHealth).toHaveBeenCalledTimes(1);

    auth.state.role = 'ADMIN';
    const admin = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/health',
    });
    expect(admin.statusCode).toBe(200);
    expect(JSON.parse(admin.body)).toMatchObject({
      vectorStore: 'pgvector',
      index: { ok: true, hnsw: true, fts: true, trgm: true },
    });
    expect(getHealth).toHaveBeenCalledTimes(2);

    const farmer = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/health',
      headers: { authorization: `Bearer ${HOUSEHOLD_TEST_TOKEN}` },
    });
    expect(farmer.statusCode).toBe(401);
    expect(JSON.parse(farmer.body)).toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(getHealth).toHaveBeenCalledTimes(2);
  });

  it('lists per-item embedding status for EDITOR and rejects household token', async () => {
    const editor = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/items?limit=5',
    });
    expect(editor.statusCode).toBe(200);
    expect(JSON.parse(editor.body)).toMatchObject({ total: 1 });
    expect(listItemStatuses).toHaveBeenCalledWith(5);

    const farmer = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/items',
      headers: { authorization: `Bearer ${HOUSEHOLD_TEST_TOKEN}` },
    });
    expect(farmer.statusCode).toBe(401);
    expect(JSON.parse(farmer.body)).toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(listItemStatuses).toHaveBeenCalledTimes(1);
  });

  it('runs reindex with jobId/summary and records audit for EDITOR', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/embeddings/reindex',
      payload: {
        limit: 10,
        dryRun: true,
        itemIds: ['01900000-0000-7000-8000-000000000201'],
      },
    });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body) as {
      jobId: string;
      summary: typeof reindexSummary;
    };
    expect(body.jobId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(body.summary).toEqual(reindexSummary);
    expect(runReindex).toHaveBeenCalledWith(
      expect.objectContaining({
        limit: 10,
        dryRun: true,
        itemIds: ['01900000-0000-7000-8000-000000000201'],
      }),
    );
    expect(recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EMBEDDING_REINDEX',
        actorId: 'admin-1',
        actorRole: 'EDITOR',
        targetId: '01900000-0000-7000-8000-000000000201',
        metadata: expect.objectContaining({
          jobId: body.jobId,
          filters: expect.objectContaining({
            limit: 10,
            dryRun: true,
            itemIds: ['01900000-0000-7000-8000-000000000201'],
          }),
          summary: expect.objectContaining({
            total: 1,
            skipped: 1,
            failed: 0,
          }),
        }),
      }),
    );
  });

  it('rejects reindex for household token and validates request input with 400', async () => {
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/embeddings/reindex',
      payload: {},
      headers: { authorization: `Bearer ${HOUSEHOLD_TEST_TOKEN}` },
    });
    expect(forbidden.statusCode).toBe(401);
    expect(runReindex).not.toHaveBeenCalled();
    expect(recordAudit).not.toHaveBeenCalled();

    auth.state.role = 'ADMIN';
    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/embeddings/reindex',
      payload: { itemIds: ['not-a-uuid'], limit: 0, batchSize: 101 },
    });
    expect(invalid.statusCode).toBe(400);
    expect(JSON.parse(invalid.body)).toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    expect(runReindex).not.toHaveBeenCalled();

    const unknownField = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/embeddings/reindex',
      payload: { unexpected: true },
    });
    expect(unknownField.statusCode).toBe(400);
    expect(runReindex).not.toHaveBeenCalled();
  });
});
