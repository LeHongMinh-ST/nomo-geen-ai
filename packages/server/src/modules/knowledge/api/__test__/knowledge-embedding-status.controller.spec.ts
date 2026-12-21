import { Reflector } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { AccountRole } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../../../../shared/auth/roles.guard.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { KnowledgeService } from '../../application/knowledge.service.js';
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
};

describe('KnowledgeController GET /knowledge/embeddings/status', () => {
  let app: NestFastifyApplication;
  let role: AccountRole;
  const getStatus = vi.fn();

  beforeEach(async () => {
    role = 'EDITOR';
    getStatus.mockReset().mockResolvedValue(statusPayload);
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
            getHealth: vi.fn(),
            getItemStatus: vi.fn(),
          },
        },
        { provide: KnowledgeReindexService, useValue: {} },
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

  it('returns embedding status for EDITOR and ADMIN, rejects FARMER', async () => {
    const editor = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/status',
    });
    expect(editor.statusCode).toBe(200);
    expect(JSON.parse(editor.body)).toEqual(statusPayload);
    expect(getStatus).toHaveBeenCalledTimes(1);

    role = 'ADMIN';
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

    role = 'FARMER';
    const farmer = await app.inject({
      method: 'GET',
      url: '/api/v1/knowledge/embeddings/status',
    });
    expect(farmer.statusCode).toBe(403);
    expect(JSON.parse(farmer.body)).toMatchObject({ code: 'FORBIDDEN' });
    expect(getStatus).toHaveBeenCalledTimes(2);
  });
});
