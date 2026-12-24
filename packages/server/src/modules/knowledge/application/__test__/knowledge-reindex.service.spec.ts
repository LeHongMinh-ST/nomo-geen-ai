import type { KnowledgeItem } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AiRoutingConfigService } from '../../../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import type { Clock } from '../../../../shared/clock/clock.js';
import type { EmbeddingDescriptor } from '../../../../shared/vector/embedding.types.js';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import { KNOWLEDGE_CHUNKER_VERSION } from '../../domain/knowledge-chunker.js';
import {
  type KnowledgeIngestionStateRepository,
  type KnowledgeIngestionStateSnapshot,
} from '../../domain/knowledge-ingestion-state.js';
import type { KnowledgeChunkIndexPort } from '../../domain/knowledge-search.port.js';
import type { KnowledgeIngestionService } from '../knowledge-ingestion.service.js';
import { KnowledgeReindexService } from '../knowledge-reindex.service.js';

const approved = {
  id: '01900000-0000-7000-8000-000000000201',
  kind: 'GUIDE',
  title: 'Tài liệu mẫu',
  summary: 'Tóm tắt mẫu',
  content: [{ type: 'paragraph', text: 'Nội dung mẫu để tạo chunk.' }],
  scope: { all: true },
  sources: [{ title: 'Nguồn mẫu' }],
  status: 'APPROVED',
  version: 1,
  updatedAt: new Date('2026-12-20T00:00:00.000Z'),
} as unknown as KnowledgeItem;

const descriptorA: EmbeddingDescriptor = {
  provider: 'voyage',
  model: 'voyage-4',
  dimension: 1024,
  inputType: 'document',
  normalized: true,
  version: '1',
};

function routingConfig(model: string): AiRoutingConfigService {
  return {
    routing: {
      providers: [
        {
          id: 'embed',
          kind: 'voyage',
          model,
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
    },
  } as unknown as AiRoutingConfigService;
}

function state(
  overrides: Partial<KnowledgeIngestionStateSnapshot> = {},
): KnowledgeIngestionStateSnapshot {
  return {
    knowledgeItemId: approved.id,
    knowledgeVersion: 1,
    status: 'EMBEDDED',
    attempts: 1,
    lastError: null,
    chunkerVersion: KNOWLEDGE_CHUNKER_VERSION,
    embeddingDescriptor: descriptorA,
    embeddedAt: new Date('2026-12-20T00:00:00.000Z'),
    lockedUntil: null,
    updatedAt: new Date('2026-12-20T00:00:00.000Z'),
    ...overrides,
  };
}

function makeService(
  options: {
    items?: KnowledgeItem[];
    active?: { chunks: number; chunkerVersions: string[] };
    ingested?: { ingested: boolean; chunks: number; reason?: string };
    clock?: Clock;
    withStates?: boolean;
    state?: KnowledgeIngestionStateSnapshot | null;
    routing?: AiRoutingConfigService;
  } = {},
) {
  const repo = {
    findApprovedItems: vi.fn().mockResolvedValue(options.items ?? [approved]),
    findApprovedItemsByIds: vi
      .fn()
      .mockResolvedValue(options.items ?? [approved]),
  } as unknown as KnowledgeRepository;
  const ingestion = {
    ingestApprovedItem: vi
      .fn()
      .mockResolvedValue(options.ingested ?? { ingested: true, chunks: 1 }),
  } as unknown as KnowledgeIngestionService;
  const index = {
    getActiveStatus: vi
      .fn()
      .mockResolvedValue(options.active ?? { chunks: 0, chunkerVersions: [] }),
  } as unknown as KnowledgeChunkIndexPort;
  const states = options.withStates
    ? ({
        find: vi.fn().mockResolvedValue(options.state ?? null),
        ensure: vi.fn().mockResolvedValue(undefined),
        skip: vi.fn().mockResolvedValue(undefined),
        fail: vi.fn().mockResolvedValue(undefined),
        claim: vi.fn(),
        complete: vi.fn(),
        findLatestForItem: vi.fn(),
      } as unknown as KnowledgeIngestionStateRepository)
    : undefined;
  return {
    service: new KnowledgeReindexService(
      repo,
      ingestion,
      index,
      options.clock,
      states,
      options.routing,
    ),
    repo,
    ingestion,
    index,
    states,
  };
}

describe('KnowledgeReindexService (#72)', () => {
  it('dry-run reports chunks without writing or calling embedding', async () => {
    const { service, ingestion } = makeService();
    const summary = await service.run({ dryRun: true });
    expect(summary).toMatchObject({
      dryRun: true,
      total: 1,
      embedded: 0,
      chunks: expect.any(Number),
    });
    expect(summary.items[0]).toMatchObject({ status: 'would_embed' });
    expect(ingestion.ingestApprovedItem).not.toHaveBeenCalled();
  });

  it('skips already embedded items with current chunker version unless force', async () => {
    const { service, ingestion } = makeService({
      active: { chunks: 2, chunkerVersions: [KNOWLEDGE_CHUNKER_VERSION] },
    });
    const skipped = await service.run({ limit: 5 });
    expect(skipped.skipped).toBe(1);
    expect(ingestion.ingestApprovedItem).not.toHaveBeenCalled();

    const forced = await service.run({ force: true });
    expect(forced.embedded).toBe(1);
    expect(ingestion.ingestApprovedItem).toHaveBeenCalledOnce();
    expect(ingestion.ingestApprovedItem).toHaveBeenCalledWith(
      approved,
      expect.objectContaining({ allowEmbedded: true }),
    );
  });

  it('skips durable EMBEDDED state only when chunker version and descriptor space match', async () => {
    const matching = makeService({
      withStates: true,
      state: state(),
      routing: routingConfig('voyage-4'),
      active: { chunks: 1, chunkerVersions: [KNOWLEDGE_CHUNKER_VERSION] },
    });
    const skipped = await matching.service.run();
    expect(skipped.skipped).toBe(1);
    expect(skipped.items[0]?.reason).toBe('ALREADY_EMBEDDED');
    expect(matching.ingestion.ingestApprovedItem).not.toHaveBeenCalled();

    const rotated = makeService({
      withStates: true,
      state: state(),
      routing: routingConfig('voyage-5'),
      active: { chunks: 1, chunkerVersions: [KNOWLEDGE_CHUNKER_VERSION] },
    });
    const reembedded = await rotated.service.run();
    expect(reembedded.embedded).toBe(1);
    expect(rotated.ingestion.ingestApprovedItem).toHaveBeenCalledWith(
      approved,
      expect.objectContaining({ allowEmbedded: true }),
    );
  });

  it('re-embeds when active chunks or durable state use an older chunker version', async () => {
    const staleActive = makeService({
      active: { chunks: 2, chunkerVersions: ['2026.12.2'] },
    });
    const activeSummary = await staleActive.service.run();
    expect(activeSummary.embedded).toBe(1);
    expect(staleActive.ingestion.ingestApprovedItem).toHaveBeenCalledWith(
      approved,
      expect.objectContaining({ allowEmbedded: true }),
    );

    const staleState = makeService({
      withStates: true,
      state: state({ chunkerVersion: '2026.12.2' }),
      active: { chunks: 1, chunkerVersions: [KNOWLEDGE_CHUNKER_VERSION] },
    });
    const stateSummary = await staleState.service.run();
    expect(stateSummary.embedded).toBe(1);
    expect(staleState.ingestion.ingestApprovedItem).toHaveBeenCalledOnce();
  });

  it('skips approved items outside their validity window', async () => {
    const clock: Clock = { now: () => new Date('2026-12-21T00:00:00.000Z') };
    const expired = {
      ...approved,
      validTo: new Date('2026-12-20T00:00:00.000Z'),
    } as KnowledgeItem;
    const { service, ingestion, states } = makeService({
      items: [expired],
      clock,
      withStates: true,
    });
    const summary = await service.run({ limit: 5 });
    expect(summary.skipped).toBe(1);
    expect(summary.embedded).toBe(0);
    expect(summary.items[0]).toMatchObject({
      status: 'skipped',
      reason: 'NOT_EFFECTIVE',
    });
    expect(ingestion.ingestApprovedItem).not.toHaveBeenCalled();
    expect(states?.ensure).toHaveBeenCalled();
    expect(states?.skip).toHaveBeenCalledWith(
      expect.objectContaining({ knowledgeItemId: approved.id }),
    );
  });

  it('does not write ingestion state during dry-run prechecks', async () => {
    const empty = {
      ...approved,
      title: ' ',
      summary: '',
      content: [],
    } as KnowledgeItem;
    const { service, states } = makeService({
      items: [empty],
      withStates: true,
    });
    const summary = await service.run({ dryRun: true });
    expect(summary.failed).toBe(1);
    expect(summary.items[0]).toMatchObject({
      status: 'failed',
      reason: 'EMPTY_CONTENT',
    });
    expect(states?.ensure).not.toHaveBeenCalled();
    expect(states?.fail).not.toHaveBeenCalled();
  });

  it('records a failed state when an approved item has no chunkable content', async () => {
    const empty = {
      ...approved,
      title: ' ',
      summary: '',
      content: [],
    } as KnowledgeItem;
    const { service, states } = makeService({
      items: [empty],
      withStates: true,
    });
    const summary = await service.run();
    expect(summary.failed).toBe(1);
    expect(states?.fail).toHaveBeenCalledWith({
      knowledgeItemId: empty.id,
      knowledgeVersion: empty.version,
      lastError: 'EMPTY_CONTENT',
    });
  });

  it('reports failures without aborting the batch', async () => {
    const { service } = makeService({
      items: [
        approved,
        {
          ...approved,
          id: '01900000-0000-7000-8000-000000000202',
        } as KnowledgeItem,
      ],
      ingested: { ingested: false, chunks: 0, reason: 'EMBEDDING_FAILED' },
    });
    const summary = await service.run({ limit: 10 });
    expect(summary).toMatchObject({
      total: 2,
      embedded: 0,
      failed: 2,
      chunks: 0,
    });
    expect(summary.items[0]?.reason).toBe('EMBEDDING_FAILED');
  });
});
