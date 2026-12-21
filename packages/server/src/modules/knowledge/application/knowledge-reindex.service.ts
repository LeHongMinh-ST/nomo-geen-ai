import { Inject, Injectable, Optional } from '@nestjs/common';
import type { KnowledgeItem } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { isKnowledgeItemEffective } from '../domain/knowledge.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import {
  chunkKnowledgeItem,
  DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
} from '../domain/knowledge-chunker.js';
import {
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
        results.push(
          await this.processItem(item, {
            force: Boolean(options.force),
            dryRun: Boolean(options.dryRun),
          }),
        );
        const last = results.at(-1);
        if (
          last &&
          (last.status === 'embedded' || last.status === 'would_embed')
        ) {
          chunksTotal += last.chunks;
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
    if (!isKnowledgeItemEffective(item, this.clock?.now())) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'skipped',
        chunks: 0,
        reason: 'NOT_EFFECTIVE',
      };
    }
    const chunked = chunkKnowledgeItem(item);
    if (chunked.truncated) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'failed',
        chunks: 0,
        reason: 'TOO_MANY_CHUNKS',
      };
    }
    if (!options.force && this.index?.getActiveStatus) {
      const active = await this.index.getActiveStatus(item.id);
      const currentVersion =
        active.chunkerVersions.length > 0 &&
        active.chunkerVersions.every(
          (version) => version === DEFAULT_KNOWLEDGE_CHUNKER_POLICY.version,
        );
      if (active.chunks > 0 && currentVersion) {
        return {
          knowledgeItemId: item.id,
          version: item.version,
          status: 'skipped',
          chunks: active.chunks,
          reason: 'ALREADY_EMBEDDED',
        };
      }
    }
    if (options.dryRun) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'would_embed',
        chunks: chunked.chunks.length,
      };
    }
    const result = await this.ingestion.ingestApprovedItem(item);
    if (!result.ingested) {
      return {
        knowledgeItemId: item.id,
        version: item.version,
        status: 'failed',
        chunks: 0,
        reason: result.reason ?? 'EMBEDDING_FAILED',
      };
    }
    return {
      knowledgeItemId: item.id,
      version: item.version,
      status: 'embedded',
      chunks: result.chunks,
    };
  }
}
