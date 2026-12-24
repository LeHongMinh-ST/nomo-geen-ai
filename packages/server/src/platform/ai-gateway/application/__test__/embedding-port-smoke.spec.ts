import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import type { KnowledgeItem } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeChunkService } from '../../../../modules/knowledge/application/knowledge-chunk.service.js';
import { KnowledgeIngestionService } from '../../../../modules/knowledge/application/knowledge-ingestion.service.js';
import type { KnowledgeRepository } from '../../../../modules/knowledge/domain/knowledge.repository.js';
import type { KnowledgeChunkIndexPort } from '../../../../modules/knowledge/domain/knowledge-search.port.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import type { EmbeddingPort, EmbeddingResult } from '../../domain/ai.ports.js';
import { EMBEDDING_PORT } from '../../domain/ai.tokens.js';
import { AiRoutingConfigService } from '../../infrastructure/config/ai-routing.config.js';
import { AiCallLogService } from '../ai-call-log.service.js';
import { AiGatewayService } from '../ai-gateway.service.js';
import { ModelRouterService } from '../model-router.service.js';
import { ProviderRegistry } from '../provider-registry.service.js';

const modules: TestingModule[] = [];

function routingEnv(
  kind: 'voyage' | 'openai-compatible',
  model: string,
  inputTypeAware: boolean,
): Record<string, string> {
  return {
    AI_ROUTING_JSON: JSON.stringify({
      providers: [
        {
          id: 'embed',
          kind,
          baseUrlEnv: 'AI_EMBEDDING_BASE_URL',
          apiKeyEnv: 'AI_EMBEDDING_API_KEY',
          model,
          capabilities: ['embedding.document', 'embedding.query'],
          embedding: {
            dimension: 1024,
            normalized: true,
            inputTypeAware,
            version: '1',
          },
          limits: { timeoutMs: 5000 },
        },
      ],
      routes: {
        'rag.embed.documents': { primary: 'embed' },
        'rag.embed.queries': { primary: 'embed' },
      },
    }),
    AI_EMBEDDING_BASE_URL: 'https://embedding.test/v1',
    AI_EMBEDDING_API_KEY: 'test-key',
  };
}

interface EmbeddingRequestBody {
  model: string;
  input: string[];
  input_type?: string;
  output_dimension?: number;
  dimensions?: number;
}

function rawVector(): number[] {
  const vector = new Array<number>(1024).fill(0);
  vector[0] = 3;
  vector[1] = 4;
  return vector;
}

function stubEmbeddingFetch() {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as EmbeddingRequestBody;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: body.input.map((_, index) => ({
          embedding: rawVector(),
          index,
        })),
        usage: { total_tokens: body.input.length * 4 },
      }),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function createEmbeddingPort(env: Record<string, string>) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      { provide: ConfigService, useValue: new ConfigService(env) },
      {
        provide: PrismaService,
        useValue: { aiCallLog: { create: vi.fn().mockResolvedValue({}) } },
      },
      AiCallLogService,
      AiRoutingConfigService,
      ProviderRegistry,
      ModelRouterService,
      AiGatewayService,
      { provide: EMBEDDING_PORT, useExisting: AiGatewayService },
    ],
  }).compile();
  modules.push(moduleRef);
  return moduleRef.get<EmbeddingPort>(EMBEDDING_PORT);
}

function expectEmbedding(
  result: EmbeddingResult,
  descriptor: Record<string, unknown>,
) {
  expect(result.descriptor).toEqual(descriptor);
  expect(result.vectors).toHaveLength(1);
  const vector = result.vectors[0] ?? [];
  expect(vector).toHaveLength(1024);
  expect(vector.every((value) => Number.isFinite(value))).toBe(true);
  expect(vector[0]).toBeCloseTo(0.6, 6);
  expect(vector[1]).toBeCloseTo(0.8, 6);
  expect(Math.hypot(...vector)).toBeCloseTo(1, 6);
}

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  while (modules.length > 0) {
    await modules.pop()?.close();
  }
});

describe('EMBEDDING_PORT smoke (#71)', () => {
  it('voyage returns matching 1024-dim descriptors for document and query', async () => {
    const fetchMock = stubEmbeddingFetch();
    const port = await createEmbeddingPort(
      routingEnv('voyage', 'voyage-3', true),
    );

    const document = await port.embed({
      texts: ['Tri thức đã duyệt'],
      purpose: 'document',
    });
    const query = await port.embed({
      texts: ['Câu hỏi người dùng'],
      purpose: 'query',
    });

    expectEmbedding(document, {
      provider: 'voyage',
      model: 'voyage-3',
      dimension: 1024,
      inputType: 'document',
      normalized: true,
      version: '1',
    });
    expectEmbedding(query, {
      provider: 'voyage',
      model: 'voyage-3',
      dimension: 1024,
      inputType: 'query',
      normalized: true,
      version: '1',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const documentBody = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as EmbeddingRequestBody;
    const queryBody = JSON.parse(
      String(fetchMock.mock.calls[1]?.[1]?.body),
    ) as EmbeddingRequestBody;
    expect(documentBody).toMatchObject({
      model: 'voyage-3',
      input_type: 'document',
      output_dimension: 1024,
    });
    expect(queryBody).toMatchObject({
      model: 'voyage-3',
      input_type: 'query',
      output_dimension: 1024,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://embedding.test/v1/embeddings',
    );
  });

  it('openai-compatible returns inputType=none descriptors with dimensions=1024', async () => {
    const fetchMock = stubEmbeddingFetch();
    const port = await createEmbeddingPort(
      routingEnv('openai-compatible', 'text-embedding-3-small', false),
    );

    const document = await port.embed({
      texts: ['Tri thức đã duyệt'],
      purpose: 'document',
    });
    const query = await port.embed({
      texts: ['Câu hỏi người dùng'],
      purpose: 'query',
    });

    expectEmbedding(document, {
      provider: 'openai-compatible',
      model: 'text-embedding-3-small',
      dimension: 1024,
      inputType: 'none',
      normalized: true,
      version: '1',
    });
    expectEmbedding(query, {
      provider: 'openai-compatible',
      model: 'text-embedding-3-small',
      dimension: 1024,
      inputType: 'none',
      normalized: true,
      version: '1',
    });
    const body = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as EmbeddingRequestBody;
    expect(body).toMatchObject({
      model: 'text-embedding-3-small',
      dimensions: 1024,
    });
    expect(body.input_type).toBeUndefined();
  });

  it('provider failure surfaces reason and writes no chunk', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('embedding offline')),
    );
    const port = await createEmbeddingPort(
      routingEnv('voyage', 'voyage-3', true),
    );

    await expect(
      port.embed({ texts: ['Tri thức đã duyệt'], purpose: 'document' }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_UNAVAILABLE' });

    const approvedItem = {
      id: '01900000-0000-7000-8000-000000000201',
      kind: 'PEST_DISEASE',
      title: 'Phòng trừ sâu tơ trên cải ngọt',
      summary: 'Bắt sâu thủ công và theo dõi mặt dưới lá.',
      content: [{ text: 'Kiểm tra mặt dưới lá vào sáng sớm.' }],
      scope: { all: true },
      sources: [{ title: 'Nguồn đã duyệt' }],
      status: 'APPROVED',
      version: 1,
      authorId: 'editor-1',
      approvedBy: 'admin-1',
      approvedAt: new Date('2026-12-18T00:00:00.000Z'),
      updatedAt: new Date('2026-12-18T00:00:00.000Z'),
      createdAt: new Date('2026-12-18T00:00:00.000Z'),
    } as unknown as KnowledgeItem;
    const upsertChunks = vi.fn();
    const chunks = new KnowledgeChunkService(
      { findItemById: vi.fn() } as unknown as KnowledgeRepository,
      { upsertChunks } as unknown as KnowledgeChunkIndexPort,
    );
    const ingestion = new KnowledgeIngestionService(port, chunks);
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const result = await ingestion.ingestApprovedItem(approvedItem);

    expect(result).toMatchObject({
      ingested: false,
      chunks: 0,
      reason: 'AI_PROVIDER_UNAVAILABLE',
    });
    expect(upsertChunks).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('AI_PROVIDER_UNAVAILABLE'),
    );
  });
});
