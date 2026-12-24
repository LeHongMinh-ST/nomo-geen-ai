import { Inject, Injectable, Optional } from '@nestjs/common';
import type { KnowledgeItem } from '@prisma/client';
import { AiRoutingConfigService } from '../../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import {
  type EmbeddingDescriptor,
  embeddingSpacesMatch,
} from '../../../shared/vector/embedding.types.js';
import { isKnowledgeItemEffective } from '../domain/knowledge.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import {
  chunkKnowledgeItem,
  DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
  type KnowledgeChunkerPolicy,
} from '../domain/knowledge-chunker.js';
import {
  KNOWLEDGE_INGESTION_STATE_REPOSITORY,
  type KnowledgeIngestionStateRepository,
  type KnowledgeIngestionStateSnapshot,
} from '../domain/knowledge-ingestion-state.js';
import {
  type ActiveChunkStatus,
  KNOWLEDGE_CHUNK_INDEX_PORT,
  type KnowledgeChunkIndexPort,
} from '../domain/knowledge-search.port.js';
import { KnowledgeIngestionService } from './knowledge-ingestion.service.js';

export interface ReindexKnowledgeOptions {
  itemIds?: string[];
  limit?: number;
  force?: boolean;
  dryRun?: boolean;
  batchSize?: number;
}

export interface ReindexItemResult {
  knowledgeItemId: string;
  version: number;
  status: 'embedded' | 'would_embed' | 'skipped' | 'failed';
  chunks: number;
  reason?: string;
}

export interface ReindexKnowledgeSummary {
  dryRun: boolean;
  force: boolean;
  total: number;
  processed: number;
  embedded: number;
  skipped: number;
  failed: number;
  chunks: number;
  items: ReindexItemResult[];
}

@Injectable()
export class KnowledgeReindexService {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
    private readonly ingestion: KnowledgeIngestionService,
    @Optional()
    @Inject(KNOWLEDGE_CHUNK_INDEX_PORT)
    private readonly index?: KnowledgeChunkIndexPort,
    @Optional() @Inject(CLOCK) private readonly clock?: Clock,
    @Optional()
    @Inject(KNOWLEDGE_INGESTION_STATE_REPOSITORY)
    private readonly states?: KnowledgeIngestionStateRepository,
    @Optional()
    private readonly routingConfig?: AiRoutingConfigService,
  ) {}

  async run(
    options: ReindexKnowledgeOptions = {},
  ): Promise<ReindexKnowledgeSummary> {
    const limit = Math.max(1, Math.min(options.limit ?? 100, 10_000));
    const batchSize = Math.max(1, Math.min(options.batchSize ?? 10, 100));
    const items = options.itemIds?.length
      ? await this.repo.findApprovedItemsByIds(options.itemIds)
      : (await this.repo.findApprovedItems()).slice(0, limit);
    const selected = items.slice(0, limit);
    const results: ReindexItemResult[] = [];
    let chunksTotal = 0;

    for (let offset = 0; offset < selected.length; offset += batchSize) {
      const batch = selected.slice(offset, offset + batchSize);
      for (const item of batch) {
        const result = await this.processItem(item, {
          force: Boolean(options.force),
          dryRun: Boolean(options.dryRun),
        });
        results.push(result);
        if (result.status === 'embedded' || result.status === 'would_embed') {
          chunksTotal += result.chunks;
        }
      }
    }

    return {
      dryRun: Boolean(options.dryRun),
      force: Boolean(options.force),
      total: selected.length,
      processed: results.filter((item) => item.status !== 'skipped').length,
      embedded: results.filter((item) => item.status === 'embedded').length,
      skipped: results.filter((item) => item.status === 'skipped').length,
      failed: results.filter((item) => item.status === 'failed').length,
      chunks: chunksTotal,
      items: results,
    };
  }

  private async processItem(
    item: KnowledgeItem,
    options: { force: boolean; dryRun: boolean },
  ): Promise<ReindexItemResult> {
    const policy = DEFAULT_KNOWLEDGE_CHUNKER_POLICY;
    if (!isKnowledgeItemEffective(item, this.clock?.now())) {
      if (!options.dryRun) await this.markSkipped(item, policy);
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'skipped',
        chunks: 0,
        reason: 'NOT_EFFECTIVE',
      };
    }
    const chunked = chunkKnowledgeItem(item, policy);
    if (chunked.truncated) {
      if (!options.dryRun)
        await this.markFailed(item, policy, 'TOO_MANY_CHUNKS');
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'failed',
        chunks: 0,
        reason: 'TOO_MANY_CHUNKS',
      };
    }
    if (chunked.chunks.length === 0) {
      if (!options.dryRun) await this.markFailed(item, policy, 'EMPTY_CONTENT');
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'failed',
        chunks: 0,
        reason: 'EMPTY_CONTENT',
      };
    }

    const expectedDescriptor = this.expectedDocumentDescriptor();
    const [active, state] = await Promise.all([
      this.readActiveStatus(item.id),
      this.states ? this.states.find(item.id, item.version) : null,
    ]);
    if (
      !options.force &&
      this.isAlreadyEmbedded(active, state, expectedDescriptor)
    ) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'skipped',
        chunks: active.chunks,
        reason: 'ALREADY_EMBEDDED',
      };
    }
    if (options.dryRun) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'would_embed',
        chunks: chunked.chunks.length,
      };
    }

    // Reindex has already checked idempotency above, so it may replace an
    // existing EMBEDDED state (including descriptor/chunker-version changes).
    const result = await this.ingestion.ingestApprovedItem(item, {
      chunkerPolicy: policy,
      allowEmbedded: true,
    });
    if (result.ingested) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'embedded',
        chunks: result.chunks,
      };
    }
    if (
      result.reason === 'ALREADY_EMBEDDED' ||
      result.reason === 'NOT_EFFECTIVE' ||
      result.reason === 'NOT_APPROVED'
    ) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'skipped',
        chunks: 0,
        reason: result.reason,
      };
    }
    return {
      knowledgeItemId: item.id,
      version: item.version,
      status: 'failed',
      chunks: 0,
      reason: result.reason ?? 'EMBEDDING_FAILED',
    };
  }

  private async readActiveStatus(
    knowledgeItemId: string,
  ): Promise<ActiveChunkStatus> {
    if (!this.index?.getActiveStatus) {
      return { chunks: 0, chunkerVersions: [] };
    }
    try {
      return await this.index.getActiveStatus(knowledgeItemId);
    } catch {
      return { chunks: 0, chunkerVersions: [] };
    }
  }

  private isAlreadyEmbedded(
    active: ActiveChunkStatus,
    state: KnowledgeIngestionStateSnapshot | null,
    expectedDescriptor: EmbeddingDescriptor | null,
  ): boolean {
    if (active.chunks <= 0) return false;
    if (
      !active.chunkerVersions.length ||
      !active.chunkerVersions.every(
        (version) => version === DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
      )
    ) {
      return false;
    }
    if (!this.states) return true;
    if (state?.status !== 'EMBEDDED') return false;
    if (state.chunkerVersion !== DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version) {
      return false;
    }
    if (
      expectedDescriptor &&
      !embeddingSpacesMatch(state.embeddingDescriptor, expectedDescriptor)
    ) {
      return false;
    }
    return true;
  }

  private expectedDocumentDescriptor(): EmbeddingDescriptor | null {
    const routing = this.routingConfig?.routing;
    if (!routing) return null;
    const route = routing.routes['rag.embed.documents'];
    if (!route) return null;
    const provider = routing.providers.find(
      (candidate) => candidate.id === route.primary,
    );
    const embedding = provider?.embedding;
    if (!provider || !embedding) return null;
    return {
      provider: provider.kind,
      model: provider.model,
      dimension: embedding.dimension,
      inputType: embedding.inputTypeAware === false ? 'none' : 'document',
      normalized: embedding.normalized !== false,
      version: embedding.version ?? '1',
    };
  }

  private async markSkipped(
    item: KnowledgeItem,
    policy: KnowledgeChunkerPolicy,
  ): Promise<void> {
    if (!this.states) return;
    const input = {
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
      chunkerVersion: policy.version,
    };
    await this.states.ensure(input);
    await this.states.skip(input);
  }

  private async markFailed(
    item: KnowledgeItem,
    policy: KnowledgeChunkerPolicy,
    reason: string,
  ): Promise<void> {
    if (!this.states) return;
    await this.states.ensure({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
      chunkerVersion: policy.version,
    });
    await this.states.fail({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
      lastError: reason,
    });
  }
}
