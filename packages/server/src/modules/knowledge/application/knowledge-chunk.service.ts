import { Inject, Injectable, Optional } from '@nestjs/common';
import { z } from 'zod';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { sha256Hex } from '../../../shared/text/text.util.js';
import type { EmbeddingDescriptor } from '../../../shared/vector/embedding.types.js';
import { assertValidVector } from '../../../shared/vector/vector.util.js';
import { isKnowledgeItemEffective } from '../domain/knowledge.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import {
  KNOWLEDGE_CHUNK_INDEX_PORT,
  KNOWLEDGE_VECTOR_DIMENSION,
  type KnowledgeChunkIndexPort,
} from '../domain/knowledge-search.port.js';

const descriptorSchema = z.object({
  provider: z.string().trim().min(1),
  model: z.string().trim().min(1),
  dimension: z.number().int().positive(),
  inputType: z.enum(['document', 'query', 'none']),
  normalized: z.boolean(),
  version: z.string().trim().min(1),
});

const chunkSchema = z.object({
  chunkIndex: z.number().int().nonnegative(),
  text: z.string().trim().min(1),
  contentHash: z.string().min(1).max(100).optional(),
  vector: z.array(z.number()),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const ingestSchema = z.object({
  knowledgeVersion: z.number().int().positive().optional(),
  embedding: descriptorSchema,
  chunks: z.array(chunkSchema).min(1).max(500),
});

export type IngestChunksInput = unknown;

export interface IngestChunksResult {
  knowledgeItemId: string;
  knowledgeVersion: number;
  chunks: number;
  descriptor: EmbeddingDescriptor;
}

@Injectable()
export class KnowledgeChunkService {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
    @Inject(KNOWLEDGE_CHUNK_INDEX_PORT)
    private readonly index: KnowledgeChunkIndexPort,
    @Optional() @Inject(CLOCK) private readonly clock?: Clock,
  ) {}

  async ingestChunks(
    knowledgeItemId: string,
    rawInput: IngestChunksInput,
  ): Promise<IngestChunksResult> {
    const parsed = ingestSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw badRequest(
        'INVALID_EMBEDDING_PAYLOAD',
        'Payload embedding không đúng cấu trúc.',
        parsed.error.issues,
      );
    }
    const input = parsed.data;
    const item = await this.repo.findItemById(knowledgeItemId);
    if (!item) {
      throw notFound('KNOWLEDGE_NOT_FOUND', 'Không tìm thấy tri thức.');
    }
    if (item.status !== 'APPROVED') {
      throw conflict(
        'KNOWLEDGE_NOT_APPROVED',
        'Chỉ tri thức đã duyệt mới được ingest embedding.',
      );
    }
    if (!isKnowledgeItemEffective(item, this.clock?.now())) {
      throw conflict(
        'KNOWLEDGE_NOT_EFFECTIVE',
        'Chỉ tri thức đã duyệt còn hiệu lực mới được ingest embedding.',
      );
    }
    const knowledgeVersion = input.knowledgeVersion ?? item.version;
    if (knowledgeVersion !== item.version) {
      throw conflict(
        'KNOWLEDGE_VERSION_MISMATCH',
        'knowledgeVersion phải trùng phiên bản hiện tại của tri thức.',
        { expected: item.version, received: knowledgeVersion },
      );
    }
    const descriptor: EmbeddingDescriptor = input.embedding;
    if (descriptor.dimension !== KNOWLEDGE_VECTOR_DIMENSION) {
      throw badRequest(
        'EMBEDDING_SPACE_MISMATCH',
        `KnowledgeChunk chỉ hỗ trợ ${KNOWLEDGE_VECTOR_DIMENSION} chiều; nhận ${descriptor.dimension}.`,
      );
    }
    if (descriptor.inputType === 'query') {
      throw badRequest(
        'EMBEDDING_INPUT_TYPE_INVALID',
        'Chunk tài liệu phải dùng inputType document hoặc none, không dùng query.',
      );
    }

    const chunkIndexes = new Set<number>();
    const chunks = input.chunks.map((chunk) => {
      if (chunkIndexes.has(chunk.chunkIndex)) {
        throw badRequest(
          'DUPLICATE_CHUNK_INDEX',
          `chunkIndex bị trùng: ${chunk.chunkIndex}.`,
        );
      }
      chunkIndexes.add(chunk.chunkIndex);
      const vector = assertValidVector(
        chunk.vector,
        descriptor.dimension,
        `chunks[${chunk.chunkIndex}].vector`,
      );
      if (descriptor.normalized) {
        const norm = Math.sqrt(
          vector.reduce((sum, value) => sum + value * value, 0),
        );
        if (Math.abs(norm - 1) > 0.01) {
          throw badRequest(
            'INVALID_EMBEDDING_VECTOR',
            `chunks[${chunk.chunkIndex}].vector được khai báo normalized=true nhưng norm=${norm}.`,
          );
        }
      }
      const contentHash = sha256Hex(chunk.text);
      if (
        chunk.contentHash &&
        chunk.contentHash !== contentHash &&
        chunk.contentHash !== `sha256:${contentHash}`
      ) {
        throw badRequest(
          'EMBEDDING_HASH_MISMATCH',
          `contentHash không khớp nội dung chunk ${chunk.chunkIndex}.`,
        );
      }
      return {
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        contentHash,
        vector,
        metadata: chunk.metadata ?? {},
      };
    });

    await this.index.upsertChunks({
      knowledgeItemId: item.id,
      knowledgeVersion,
      descriptor,
      chunks,
    });
    return {
      knowledgeItemId: item.id,
      knowledgeVersion,
      chunks: chunks.length,
      descriptor,
    };
  }
  async deactivateChunks(knowledgeItemId: string): Promise<void> {
    await this.index.deactivateItem?.(knowledgeItemId);
  }
}
