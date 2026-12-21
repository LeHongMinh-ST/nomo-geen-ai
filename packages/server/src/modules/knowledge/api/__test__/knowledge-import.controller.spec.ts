import { readFileSync } from 'node:fs';
import { Reflector } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { AccountRole, KnowledgeItem } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../../../../shared/auth/roles.guard.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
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
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import { KNOWLEDGE_SEARCH_PORT } from '../../domain/knowledge-search.port.js';
import { KnowledgeController } from '../knowledge.controller.js';

const validItem = {
  externalId: 'kb-http-1',
  kind: 'GUIDE',
  title: 'Tưới rau mùa nắng',
  summary: 'Tưới sáng sớm và kiểm tra độ ẩm đất.',
  content: [{ type: 'paragraph', text: 'Tưới gốc, tránh làm ướt lá.' }],
  scope: { all: true },
  sources: [{ title: 'Nguồn mẫu' }],
};

describe('KnowledgeController import API (#74)', () => {
  let app: NestFastifyApplication;
  let role: AccountRole;
  let importService: KnowledgeImportService;
  const existing = new Map<string, KnowledgeItem>();
  const findItemByExternalId = vi.fn(async (externalId: string) => {
    return existing.get(externalId) ?? null;
  });
  const createItem = vi.fn(
    async (_authorId: string, input: Record<string, unknown>) => {
      const item = {
        id: `kb-${existing.size + 1}`,
        externalId: input.externalId,
        status: 'DRAFT',
        ...input,
      } as unknown as KnowledgeItem;
      if (typeof input.externalId === 'string') {
        existing.set(input.externalId, item);
      }
      return item;
    },
  );
  const submitForReview = vi.fn(async (id: string) => ({
    id,
    status: 'REVIEW',
  }));

  beforeEach(async () => {
    role = 'EDITOR';
    existing.clear();
    findItemByExternalId.mockClear();
    createItem.mockClear();
    submitForReview.mockClear();
    const repo = {
      listReferenceEntries: vi.fn(async (kind?: string) =>
        kind === 'SPECIES'
          ? [
              {
                kind: 'SPECIES',
                code: 'CROP_CABBAGE_SWEET',
                name: 'Cải ngọt',
              },
              { kind: 'SPECIES', code: 'CROP_TOMATO', name: 'Cà chua' },
            ]
          : [{ kind: 'PROVINCE', code: '01', name: 'Hà Nội' }],
      ),
      findItemByExternalId,
    } as unknown as KnowledgeRepository;
    const knowledge = {
      createItem,
      submitForReview,
    } as unknown as KnowledgeService;
    importService = new KnowledgeImportService(repo, knowledge);

    const moduleRef = await Test.createTestingModule({
      controllers: [KnowledgeController],
      providers: [
        { provide: KnowledgeService, useValue: knowledge },
        { provide: KnowledgeChunkService, useValue: {} },
        { provide: PestDiseaseService, useValue: {} },
        { provide: ReferenceCatalogService, useValue: {} },
        { provide: ProductCatalogService, useValue: {} },
        { provide: UnansweredQuestionService, useValue: {} },
        { provide: KnowledgeImportService, useValue: importService },
        { provide: KnowledgeEmbeddingStatusService, useValue: {} },
        { provide: KnowledgeReindexService, useValue: {} },
        { provide: KnowledgeAuditService, useValue: {} },
        { provide: KNOWLEDGE_SEARCH_PORT, useValue: { search: vi.fn() } },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    app.useGlobalGuards(new RolesGuard(new Reflector()));
    const fastify = app.getHttpAdapter().getInstance();
    fastify.addHook(
      'onRequest',
      (request: { user?: unknown }, _reply: unknown, done: () => void) => {
        request.user = {
          accountId: 'acc-1',
          householdId: 'hh-1',
          role,
          sessionId: 'sess-1',
        };
        done();
      },
    );
    await app.init();
    await fastify.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('previews and commits for EDITOR/ADMIN and rejects FARMER with 403', async () => {
    const preview = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import/preview',
      payload: { items: [validItem] },
    });
    expect(preview.statusCode).toBe(201);
    expect(JSON.parse(preview.body)).toMatchObject({
      total: 1,
      valid: 1,
      invalid: 0,
    });

    role = 'ADMIN';
    const commit = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import',
      payload: { items: [validItem], targetStatus: 'REVIEW' },
    });
    expect(commit.statusCode).toBe(201);
    expect(JSON.parse(commit.body)).toMatchObject({
      total: 1,
      created: 1,
      failed: 0,
    });
    expect(createItem).toHaveBeenCalledWith(
      'acc-1',
      expect.objectContaining({ externalId: 'kb-http-1' }),
    );
    expect(submitForReview).toHaveBeenCalledWith('kb-1');

    role = 'FARMER';
    const forbiddenPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import/preview',
      payload: { items: [validItem] },
    });
    expect(forbiddenPreview.statusCode).toBe(403);
    expect(JSON.parse(forbiddenPreview.body)).toMatchObject({
      code: 'FORBIDDEN',
    });
    const forbiddenCommit = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import',
      payload: { items: [{ ...validItem, externalId: 'kb-http-2' }] },
    });
    expect(forbiddenCommit.statusCode).toBe(403);
    expect(JSON.parse(forbiddenCommit.body)).toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(createItem).toHaveBeenCalledTimes(1);
  });

  it('returns 400 for invalid import/preview payloads', async () => {
    role = 'ADMIN';
    const badFormat = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import/preview',
      payload: { format: 'xml', content: 'x' },
    });
    expect(badFormat.statusCode).toBe(400);
    expect(JSON.parse(badFormat.body)).toMatchObject({
      code: 'VALIDATION_FAILED',
    });

    const badStatus = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import',
      payload: { items: [validItem], targetStatus: 'APPROVED' },
    });
    expect(badStatus.statusCode).toBe(400);
    expect(JSON.parse(badStatus.body)).toMatchObject({
      code: 'VALIDATION_FAILED',
    });

    const missingContentPreview = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import/preview',
      payload: {},
    });
    expect(missingContentPreview.statusCode).toBe(400);
    expect(JSON.parse(missingContentPreview.body)).toMatchObject({
      code: 'IMPORT_CONTENT_REQUIRED',
    });

    const invalidJson = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import',
      payload: { format: 'json', content: '{bad json' },
    });
    expect(invalidJson.statusCode).toBe(400);
    expect(JSON.parse(invalidJson.body)).toMatchObject({
      code: 'INVALID_IMPORT_JSON',
    });
    expect(createItem).not.toHaveBeenCalled();
  });

  it('previews the sample RAG fixture over HTTP without writing', async () => {
    const items = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../prisma/seed-data/knowledge-rag-sample.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as unknown[];
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/import/preview',
      payload: { items },
    });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body) as {
      total: number;
      valid: number;
      invalid: number;
    };
    expect(body).toMatchObject({
      total: items.length,
      valid: items.length,
      invalid: 0,
    });
    expect(createItem).not.toHaveBeenCalled();
  });
});
