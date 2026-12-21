import type { KnowledgeItem } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { OutboxHandlers } from '../../../../shared/outbox/outbox-handlers.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../../domain/knowledge.events.js';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import { KnowledgeIngestionHandler } from '../knowledge-ingestion.handler.js';
import type { KnowledgeIngestionService } from '../knowledge-ingestion.service.js';

const approved = {
  id: '01900000-0000-7000-8000-000000000201',
  status: 'APPROVED',
  version: 1,
} as unknown as KnowledgeItem;

describe('KnowledgeIngestionHandler (#72)', () => {
  it('registers the outbox event and strictly ingests approved items', async () => {
    let registered:
      | ((event: { payload: Record<string, unknown> }) => Promise<void>)
      | undefined;
    const handlers = {
      register: vi.fn((_type: string, handler: typeof registered) => {
        registered = handler;
      }),
    } as unknown as OutboxHandlers;
    const ingestion = {
      ingestApprovedItemStrict: vi
        .fn()
        .mockResolvedValue({ ingested: true, chunks: 1 }),
    } as unknown as KnowledgeIngestionService;
    const repo = {
      findItemById: vi.fn().mockResolvedValue(approved),
    } as unknown as KnowledgeRepository;
    const handler = new KnowledgeIngestionHandler(handlers, ingestion, repo);
    handler.onModuleInit();
    expect(handlers.register).toHaveBeenCalledWith(
      KNOWLEDGE_INGESTION_EVENT,
      expect.any(Function),
    );
    await registered?.({
      payload: { knowledgeItemId: approved.id, knowledgeVersion: 1 },
    });
    expect(ingestion.ingestApprovedItemStrict).toHaveBeenCalledWith(approved);
  });

  it('ignores items no longer approved/retired', async () => {
    let registered:
      | ((event: { payload: Record<string, unknown> }) => Promise<void>)
      | undefined;
    const handlers = {
      register: vi.fn((_type: string, handler: typeof registered) => {
        registered = handler;
      }),
    } as unknown as OutboxHandlers;
    const ingestion = {
      ingestApprovedItemStrict: vi.fn(),
      skipItem: vi.fn().mockResolvedValue(undefined),
    } as unknown as KnowledgeIngestionService;
    const repo = {
      findItemById: vi
        .fn()
        .mockResolvedValue({ ...approved, status: 'RETIRED' }),
    } as unknown as KnowledgeRepository;
    const handler = new KnowledgeIngestionHandler(handlers, ingestion, repo);
    handler.onModuleInit();
    await registered?.({ payload: { knowledgeItemId: approved.id } });
    expect(ingestion.ingestApprovedItemStrict).not.toHaveBeenCalled();
    expect(ingestion.skipItem).toHaveBeenCalledWith({
      knowledgeItemId: approved.id,
      knowledgeVersion: approved.version,
    });
  });

  it('skips approved items outside their validity window', async () => {
    let registered:
      | ((event: { payload: Record<string, unknown> }) => Promise<void>)
      | undefined;
    const handlers = {
      register: vi.fn((_type: string, handler: typeof registered) => {
        registered = handler;
      }),
    } as unknown as OutboxHandlers;
    const ingestion = {
      ingestApprovedItemStrict: vi.fn(),
      skipItem: vi.fn().mockResolvedValue(undefined),
    } as unknown as KnowledgeIngestionService;
    const repo = {
      findItemById: vi.fn().mockResolvedValue({
        ...approved,
        validTo: new Date('2026-12-20T00:00:00.000Z'),
      }),
    } as unknown as KnowledgeRepository;
    const handler = new KnowledgeIngestionHandler(handlers, ingestion, repo, {
      now: () => new Date('2026-12-21T00:00:00.000Z'),
    });
    handler.onModuleInit();
    await registered?.({ payload: { knowledgeItemId: approved.id } });
    expect(ingestion.ingestApprovedItemStrict).not.toHaveBeenCalled();
    expect(ingestion.skipItem).toHaveBeenCalledWith({
      knowledgeItemId: approved.id,
      knowledgeVersion: approved.version,
    });
  });

  it('propagates failures so the outbox dispatcher retries with backoff', async () => {
    let registered:
      | ((event: { payload: Record<string, unknown> }) => Promise<void>)
      | undefined;
    const handlers = {
      register: vi.fn((_type: string, handler: typeof registered) => {
        registered = handler;
      }),
    } as unknown as OutboxHandlers;
    const ingestion = {
      ingestApprovedItemStrict: vi
        .fn()
        .mockRejectedValue(new Error('AI_TIMEOUT')),
    } as unknown as KnowledgeIngestionService;
    const repo = {
      findItemById: vi.fn().mockResolvedValue(approved),
    } as unknown as KnowledgeRepository;
    const handler = new KnowledgeIngestionHandler(handlers, ingestion, repo);
    handler.onModuleInit();
    await expect(
      registered?.({ payload: { knowledgeItemId: approved.id } }),
    ).rejects.toThrow('AI_TIMEOUT');
  });
});
