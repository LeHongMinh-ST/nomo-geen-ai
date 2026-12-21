import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { KnowledgeItem } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import {
  badRequest,
  serviceUnavailable,
} from '../../../shared/errors/domain-error.js';
import type { EmbeddingPort } from '../../ai-gateway/domain/ai.ports.js';
import { EMBEDDING_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { isKnowledgeItemEffective } from '../domain/knowledge.js';
import {
  chunkKnowledgeItem,
  DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
  type KnowledgeChunkerPolicy,
} from '../domain/knowledge-chunker.js';
import {
  KNOWLEDGE_INGESTION_STATE_REPOSITORY,
  type KnowledgeIngestionStateRepository,
} from '../domain/knowledge-ingestion-state.js';
import { KNOWLEDGE_VECTOR_DIMENSION } from '../domain/knowledge-search.port.js';
import { KnowledgeChunkService } from './knowledge-chunk.service.js';

export { buildKnowledgeChunks } from '../domain/knowledge-chunker.js';

export interface KnowledgeIngestionResult {
  ingested: boolean;
  chunks: number;
  reason?: string;
  chunkerVersion?: string;
}

export interface KnowledgeIngestionOptions {
  chunkerPolicy?: KnowledgeChunkerPolicy;
  /** Outbox/worker path needs failures to throw so retry/backoff happens. */
  throwOnFailure?: boolean;
  /** Explicit reindex/force may replace an already EMBEDDED item. */
  allowEmbedded?: boolean;
}

const DEFAULT_INGEST_LOCK_MS = 300_000;

@Injectable()
export class KnowledgeIngestionService {
  private readonly logger = new Logger(KnowledgeIngestionService.name);
  private readonly lockMs: number;
  private readonly minIntervalMs: number;
  private throttleChain: Promise<void> = Promise.resolve();
  private lastEmbedAt = 0;

  constructor(
    @Inject(EMBEDDING_PORT)
    private readonly embedding: EmbeddingPort,
    private readonly chunks: KnowledgeChunkService,
    @Optional() @Inject(CLOCK) private readonly clock?: Clock,
    @Optional()
    @Inject(KNOWLEDGE_INGESTION_STATE_REPOSITORY)
    private readonly states?: KnowledgeIngestionStateRepository,
    @Optional() config?: ConfigService,
  ) {
    this.lockMs =
      config?.get<number>('RAG_INGEST_LOCK_MS') ?? DEFAULT_INGEST_LOCK_MS;
    this.minIntervalMs = config?.get<number>('RAG_EMBED_MIN_INTERVAL_MS') ?? 0;
  }

  async ingestApprovedItem(
    item: KnowledgeItem,
    options: KnowledgeIngestionOptions = {},
  ): Promise<KnowledgeIngestionResult> {
    const policy = options.chunkerPolicy ?? DEFAULT_KNOWLEDGE_CHUNKER_POLICY;
    if (item.status !== 'APPROVED') {
      await this.markSkipped(item, policy);
      if (options.throwOnFailure) {
        throw badRequest(
          'KNOWLEDGE_NOT_APPROVED',
          'Chỉ tri thức đã duyệt mới được embed.',
        );
      }
      return { ingested: false, chunks: 0, reason: 'NOT_APPROVED' };
    }
    if (!isKnowledgeItemEffective(item, this.clock?.now())) {
      await this.markSkipped(item, policy);
      return {
        ingested: false,
        chunks: 0,
        reason: 'NOT_EFFECTIVE',
        chunkerVersion: policy.version,
      };
    }
    const chunked = chunkKnowledgeItem(item, policy);
    if (chunked.truncated) {
      await this.markFailed(item, 'TOO_MANY_CHUNKS', policy.version);
      if (options.throwOnFailure) {
        throw badRequest(
          'TOO_MANY_CHUNKS',
          `Tri thức tạo quá ${policy.maxChunks} chunk; cần chia nhỏ nội dung.`,
        );
      }
      return {
        ingested: false,
        chunks: 0,
        reason: 'TOO_MANY_CHUNKS',
        chunkerVersion: policy.version,
      };
    }
    const built = chunked.chunks;
    if (built.length === 0) {
      await this.markFailed(item, 'EMPTY_CONTENT', policy.version);
      if (options.throwOnFailure) {
        throw serviceUnavailable(
          'EMPTY_CONTENT',
          'Tri thức không có nội dung để chunk.',
        );
      }
      return {
        ingested: false,
        chunks: 0,
        reason: 'EMPTY_CONTENT',
        chunkerVersion: policy.version,
      };
    }

    if (this.states) {
      const claim = await this.states.claim({
        knowledgeItemId: item.id,
        knowledgeVersion: item.version,
        chunkerVersion: policy.version,
        leaseMs: this.lockMs,
        allowEmbedded: Boolean(options.allowEmbedded),
      });
      if (claim === 'ALREADY_EMBEDDED') {
        return {
          ingested: false,
          chunks: 0,
          reason: 'ALREADY_EMBEDDED',
          chunkerVersion: policy.version,
        };
      }
      if (claim === 'LOCKED') {
        if (options.throwOnFailure) {
          throw serviceUnavailable(
            'KNOWLEDGE_INGESTION_LOCKED',
            'Tri thức đang được ingest bởi worker khác.',
          );
        }
        return {
          ingested: false,
          chunks: 0,
          reason: 'KNOWLEDGE_INGESTION_LOCKED',
          chunkerVersion: policy.version,
        };
      }
    }

    try {
      await this.throttleEmbedding();
      const embedded = await this.embedding.embed({
        texts: built.map((chunk) => chunk.text),
        purpose: 'document',
      });
      const descriptor = embedded.descriptor;
      if (descriptor.dimension !== KNOWLEDGE_VECTOR_DIMENSION) {
        throw badRequest(
          'EMBEDDING_SPACE_MISMATCH',
          `Embedding trả ${descriptor.dimension} chiều; RAG yêu cầu ${KNOWLEDGE_VECTOR_DIMENSION}.`,
        );
      }
      if (descriptor.inputType === 'query') {
        throw badRequest(
          'EMBEDDING_INPUT_TYPE_INVALID',
          'Chunk tài liệu không được dùng inputType=query.',
        );
      }
      if (embedded.vectors.length !== built.length) {
        throw serviceUnavailable(
          'EMBEDDING_COUNT_MISMATCH',
          'Provider trả số vector không khớp số chunk.',
        );
      }
      const scopeMetadata =
        item.scope &&
        typeof item.scope === 'object' &&
        !Array.isArray(item.scope)
          ? (item.scope as Record<string, unknown>)
          : {};
      const result = await this.chunks.ingestChunks(item.id, {
        knowledgeVersion: item.version,
        embedding: descriptor,
        chunks: built.map((chunk, index) => ({
          chunkIndex: chunk.metadata.chunkIndex,
          text: chunk.text,
          vector: embedded.vectors[index],
          metadata: {
            ...chunk.metadata,
            scope: scopeMetadata,
            updatedAt: item.updatedAt.toISOString(),
            kind: item.kind,
            sources: Array.isArray(item.sources) ? item.sources.length : 0,
          },
        })),
      });
      await this.states?.complete({
        knowledgeItemId: item.id,
        knowledgeVersion: item.version,
        chunkerVersion: policy.version,
        embeddingDescriptor: descriptor,
        embeddedAt: this.clock?.now() ?? new Date(),
      });
      return {
        ingested: true,
        chunks: result.chunks,
        chunkerVersion: policy.version,
      };
    } catch (error) {
      const reason = errorCode(error) ?? 'EMBEDDING_FAILED';
      await this.markFailed(item, reason, policy.version);
      this.logger.warn(
        `Knowledge embedding unavailable for item ${item.id}@${item.version}: ${reason}`,
      );
      if (options.throwOnFailure) {
        if (error instanceof Error) throw error;
        throw serviceUnavailable('EMBEDDING_FAILED', reason);
      }
      return {
        ingested: false,
        chunks: 0,
        reason,
        chunkerVersion: policy.version,
      };
    }
  }

  /** Strict variant used by the outbox worker so failures retry with backoff. */
  async ingestApprovedItemStrict(
    item: KnowledgeItem,
  ): Promise<KnowledgeIngestionResult> {
    return this.ingestApprovedItem(item, { throwOnFailure: true });
  }

  /** Worker records items that no longer qualify instead of retrying forever. */
  async skipItem(input: {
    knowledgeItemId: string;
    knowledgeVersion: number;
    chunkerVersion?: string;
  }): Promise<void> {
    if (!this.states) return;
    await this.states.ensure(input);
    await this.states.skip(input);
  }

  async deactivateItem(knowledgeItemId: string): Promise<void> {
    await this.chunks.deactivateChunks(knowledgeItemId);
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
    reason: string,
    chunkerVersion?: string,
  ): Promise<void> {
    if (!this.states) return;
    await this.states.ensure({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
      ...(chunkerVersion ? { chunkerVersion } : {}),
    });
    await this.states.fail({
      knowledgeItemId: item.id,
      knowledgeVersion: item.version,
      lastError: reason,
    });
  }

  /** Per-process throttle; multiple workers need shared quota config. */
  private async throttleEmbedding(): Promise<void> {
    if (this.minIntervalMs <= 0) return;
    this.throttleChain = this.throttleChain.then(async () => {
      const waitMs = this.lastEmbedAt + this.minIntervalMs - Date.now();
      if (waitMs > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
      }
      this.lastEmbedAt = Date.now();
    });
    await this.throttleChain;
  }
}

function errorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}
