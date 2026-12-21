import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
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
}

@Injectable()
export class KnowledgeIngestionService {
  private readonly logger = new Logger(KnowledgeIngestionService.name);

  constructor(
    @Inject(EMBEDDING_PORT)
    private readonly embedding: EmbeddingPort,
    private readonly chunks: KnowledgeChunkService,
    @Optional() @Inject(CLOCK) private readonly clock?: Clock,
  ) {}

  async ingestApprovedItem(
    item: KnowledgeItem,
    options: KnowledgeIngestionOptions = {},
  ): Promise<KnowledgeIngestionResult> {
    const policy = options.chunkerPolicy ?? DEFAULT_KNOWLEDGE_CHUNKER_POLICY;
    if (item.status !== 'APPROVED') {
      if (options.throwOnFailure) {
        throw badRequest(
          'KNOWLEDGE_NOT_APPROVED',
          'Chỉ tri thức đã duyệt mới được embed.',
        );
      }
      return { ingested: false, chunks: 0, reason: 'NOT_APPROVED' };
    }
    if (!isKnowledgeItemEffective(item, this.clock?.now())) {
      return {
        ingested: false,
        chunks: 0,
        reason: 'NOT_EFFECTIVE',
        chunkerVersion: policy.version,
      };
    }
    const chunked = chunkKnowledgeItem(item, policy);
    if (chunked.truncated) {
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
      if (options.throwOnFailure) {
        throw serviceUnavailable(
          'EMPTY_CONTENT',
          'Tri thức không có nội dung để chunk.',
        );
      }
      return { ingested: false, chunks: 0, reason: 'EMPTY_CONTENT' };
    }
    try {
      const embedded = await this.embedding.embed({
        texts: built.map((chunk) => chunk.text),
        purpose: 'document',
      });
      const descriptor = embedded.descriptor;
      if (descriptor.dimension !== KNOWLEDGE_VECTOR_DIMENSION) {
        if (options.throwOnFailure) {
          throw badRequest(
            'EMBEDDING_SPACE_MISMATCH',
            `Embedding trả ${descriptor.dimension} chiều; RAG yêu cầu ${KNOWLEDGE_VECTOR_DIMENSION}.`,
          );
        }
        return {
          ingested: false,
          chunks: 0,
          reason: 'EMBEDDING_SPACE_MISMATCH',
          chunkerVersion: policy.version,
        };
      }
      if (descriptor.inputType === 'query') {
        if (options.throwOnFailure) {
          throw badRequest(
            'EMBEDDING_INPUT_TYPE_INVALID',
            'Chunk tài liệu không được dùng inputType=query.',
          );
        }
        return {
          ingested: false,
          chunks: 0,
          reason: 'EMBEDDING_INPUT_TYPE_INVALID',
          chunkerVersion: policy.version,
        };
      }
      if (embedded.vectors.length !== built.length) {
        if (options.throwOnFailure) {
          throw serviceUnavailable(
            'EMBEDDING_COUNT_MISMATCH',
            'Provider trả số vector không khớp số chunk.',
          );
        }
        return {
          ingested: false,
          chunks: 0,
          reason: 'EMBEDDING_COUNT_MISMATCH',
          chunkerVersion: policy.version,
        };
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
      return {
        ingested: true,
        chunks: result.chunks,
        chunkerVersion: policy.version,
      };
    } catch (error) {
      const reason =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : 'EMBEDDING_FAILED';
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

  async deactivateItem(knowledgeItemId: string): Promise<void> {
    await this.chunks.deactivateChunks(knowledgeItemId);
  }
}
