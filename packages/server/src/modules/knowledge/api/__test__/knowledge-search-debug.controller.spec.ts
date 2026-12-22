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

const descriptor = {
  provider: 'voyage',
  model: 'voyage-4',
  dimension: 1024,
  inputType: 'query' as const,
  normalized: true,
  version: '1',
};

const searchResult = {
  retrievalMode: 'hybrid' as const,
  fallbackReason: undefined,
  kbVersion: '01900000-0000-7000-8000-000000000201@2',
  diagnostics: {
    vectorHits: 1,
    lexicalHits: 1,
    rerankApplied: true,
    embeddingDescriptor: descriptor,
  },
  chunks: [
    {
      chunkId: 'chunk-1',
      knowledgeItemId: '01900000-0000-7000-8000-000000000201',
      version: 2,
      title: 'Phòng trừ sâu tơ trên cải ngọt',
      summary: 'Bắt sâu thủ công.',
      excerpt: 'Nội dung rất dài '.repeat(80),
      kind: 'PEST_DISEASE',
      status: 'APPROVED',
      sources: [{ title: 'Nguồn đã duyệt' }],
      scope: { regionCodes: ['01'] },
      updatedAt: '2026-12-19T00:00:00.000Z',
      score: 0.9,
      vectorScore: 0.8,
      lexicalScore: 0.7,
      metadata: {},
    },
  ],
};

describe('KnowledgeController search debug API (#75)', () => {
  let app: NestFastifyApplication;
  let role: AccountRole;
  const search = vi.fn();
  const recordAudit = vi.fn();

  beforeEach(async () => {
    role = 'EDITOR';
    search.mockReset().mockResolvedValue(searchResult);
    recordAudit.mockReset();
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
        { provide: KnowledgeEmbeddingStatusService, useValue: {} },
        { provide: KnowledgeReindexService, useValue: {} },
        { provide: KnowledgeAuditService, useValue: { record: recordAudit } },
        { provide: KNOWLEDGE_SEARCH_PORT, useValue: { search } },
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

  it('returns debug search results with scores for EDITOR and ADMIN', async () => {
    const question = 'Nguyễn Văn A 0912345678 hỏi về sâu tơ';
    const editor = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/search/debug',
      payload: {
        question,
        speciesId: 'CROP_CABBAGE_SWEET',
        regionCode: '01',
        limit: 5,
      },
    });
    expect(editor.statusCode).toBe(200);
    const body = JSON.parse(editor.body) as {
      questionLength: number;
      retrievalMode: string;
      fallbackReason: string | null;
      kbVersion: string;
      diagnostics: typeof searchResult.diagnostics;
      chunks: Array<Record<string, unknown>>;
    };
    expect(body.questionLength).toBe(question.length);
    expect(body.retrievalMode).toBe('hybrid');
    expect(body.fallbackReason).toBeNull();
    expect(body.kbVersion).toBe(searchResult.kbVersion);
    expect(body.diagnostics).toEqual(searchResult.diagnostics);
    expect(body.chunks).toHaveLength(1);
    expect(body.chunks[0]).toMatchObject({
      knowledgeItemId: searchResult.chunks[0]?.knowledgeItemId,
      version: 2,
      title: searchResult.chunks[0]?.title,
      kind: 'PEST_DISEASE',
      scope: { regionCodes: ['01'] },
      updatedAt: '2026-12-19T00:00:00.000Z',
      score: 0.9,
      vectorScore: 0.8,
      lexicalScore: 0.7,
    });
    expect((body.chunks[0]?.excerpt ?? '').length).toBeLessThanOrEqual(500);
    expect(editor.body).not.toContain(question);
    expect(editor.body).not.toContain('0912345678');
    expect(search).toHaveBeenCalledWith({
      question,
      speciesIds: ['CROP_CABBAGE_SWEET'],
      regionCode: '01',
      limit: 5,
    });
    expect(recordAudit).not.toHaveBeenCalled();

    role = 'ADMIN';
    const admin = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/search/debug',
      payload: { question: 'sâu tơ' },
    });
    expect(admin.statusCode).toBe(200);
    expect(search).toHaveBeenCalledTimes(2);
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it('rejects FARMER with 403 and does not run search', async () => {
    role = 'FARMER';
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/knowledge/search/debug',
      payload: { question: 'sâu tơ' },
    });
    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.body)).toMatchObject({ code: 'FORBIDDEN' });
    expect(search).not.toHaveBeenCalled();
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid debug payloads', async () => {
    role = 'ADMIN';
    const cases: Array<Record<string, unknown>> = [
      {},
      { question: '' },
      { question: 'sâu tơ', limit: 0 },
      { question: 'sâu tơ', limit: 21 },
      { question: 'sâu tơ', unexpected: true },
    ];
    for (const payload of cases) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/knowledge/search/debug',
        payload,
      });
      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body)).toMatchObject({
        code: 'VALIDATION_FAILED',
      });
    }
    expect(search).not.toHaveBeenCalled();
    expect(recordAudit).not.toHaveBeenCalled();
  });
});
