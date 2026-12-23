import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { badRequest } from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import type { EmbeddingDescriptor } from '../../../shared/vector/embedding.types.js';
import {
  assertValidVector,
  formatVectorLiteral,
} from '../../../shared/vector/vector.util.js';
import type {
  ActiveChunkStatus,
  ChunkIndexHit,
  ChunkLexicalSearchInput,
  ChunkVectorSearchInput,
  KnowledgeChunkIndexPort,
  UpsertKnowledgeChunksInput,
} from '../domain/knowledge-search.port.js';
import { KNOWLEDGE_VECTOR_DIMENSION } from '../domain/knowledge-search.port.js';
import { lexicalQuery } from '../domain/lexical-query.js';

interface VectorRow {
  chunkId: string;
  knowledgeItemId: string;
  knowledgeVersion: number;
  content: string;
  metadata: unknown;
  vectorScore: number;
}

interface LexicalRow {
  chunkId: string;
  knowledgeItemId: string;
  knowledgeVersion: number;
  content: string;
  metadata: unknown;
  lexicalScore: number;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

@Injectable()
export class PrismaKnowledgeChunkIndex implements KnowledgeChunkIndexPort {
  constructor(private readonly prisma: PrismaService) {}

  async upsertChunks(
    input: UpsertKnowledgeChunksInput,
  ): Promise<{ chunks: number }> {
    if (input.descriptor.dimension !== KNOWLEDGE_VECTOR_DIMENSION) {
      throw badRequest(
        'EMBEDDING_SPACE_MISMATCH',
        `KnowledgeChunk chỉ hỗ trợ vector ${KNOWLEDGE_VECTOR_DIMENSION} chiều; nhận ${input.descriptor.dimension}.`,
      );
    }
    if (input.chunks.length === 0) {
      await this.deactivateItem(input.knowledgeItemId);
      return { chunks: 0 };
    }
    const vectorStrings = input.chunks.map((chunk) =>
      formatVectorLiteral(
        assertValidVector(
          chunk.vector,
          KNOWLEDGE_VECTOR_DIMENSION,
          'embedding',
        ),
      ),
    );
    const descriptorJson = JSON.stringify(input.descriptor);
    const rows = input.chunks.map((chunk, index) => {
      const metadataJson = JSON.stringify(chunk.metadata ?? {});
      return Prisma.sql`(
        ${uuidv7()}::uuid,
        ${input.knowledgeItemId}::uuid,
        ${input.knowledgeVersion},
        ${chunk.chunkIndex},
        ${chunk.text},
        ${normalizeText(chunk.text)},
        ${chunk.contentHash},
        CAST(${vectorStrings[index] ?? '[]'} AS vector),
        CAST(${descriptorJson} AS jsonb),
        CAST(${metadataJson} AS jsonb),
        now()
      )`;
    });

    // One set-based INSERT per item instead of one round-trip per chunk:
    // a 500-chunk item exceeds Prisma's 5s interactive transaction timeout
    // when inserted row by row; the batched transaction avoids that limit.
    const deactivate = this.prisma.$executeRaw`
      UPDATE "KnowledgeChunk"
      SET "isActive" = false, "updatedAt" = now()
      WHERE "knowledgeItemId" = ${input.knowledgeItemId}::uuid
    `;
    const insert = this.prisma.$executeRaw`
      INSERT INTO "KnowledgeChunk" (
        "id", "knowledgeItemId", "knowledgeVersion", "chunkIndex",
        "content", "normalizedContent", "contentHash", "embedding",
        "embeddingDescriptor", "metadata", "updatedAt"
      )
      VALUES ${Prisma.join(rows)}
      ON CONFLICT ("knowledgeItemId", "knowledgeVersion", "chunkIndex", "contentHash")
      DO UPDATE SET
        "content" = EXCLUDED."content",
        "normalizedContent" = EXCLUDED."normalizedContent",
        "embedding" = EXCLUDED."embedding",
        "embeddingDescriptor" = EXCLUDED."embeddingDescriptor",
        "metadata" = EXCLUDED."metadata",
        "isActive" = true,
        "updatedAt" = now()
    `;
    await this.prisma.$transaction([deactivate, insert]);
    return { chunks: rows.length };
  }

  async deactivateItem(knowledgeItemId: string): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE "KnowledgeChunk"
      SET "isActive" = false, "updatedAt" = now()
      WHERE "knowledgeItemId" = ${knowledgeItemId}::uuid
    `;
  }

  async getActiveStatus(knowledgeItemId: string): Promise<ActiveChunkStatus> {
    const rows = await this.prisma.$queryRaw<
      Array<{ chunks: number; chunkerVersions: string[] | null }>
    >`
      SELECT
        COUNT(*)::int AS "chunks",
        ARRAY_REMOVE(
          ARRAY_AGG(DISTINCT c."metadata"->>'chunkerVersion'),
          NULL
        ) AS "chunkerVersions"
      FROM "KnowledgeChunk" c
      WHERE c."knowledgeItemId" = ${knowledgeItemId}::uuid
        AND c."isActive" = true
    `;
    const row = rows[0];
    return {
      chunks: Number(row?.chunks ?? 0),
      chunkerVersions: row?.chunkerVersions ?? [],
    };
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    const rows = await this.prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS "count"
      FROM "KnowledgeChunk"
      WHERE "isActive" = true
    `;
    return { ok: true, message: `activeChunks=${rows[0]?.count ?? 0}` };
  }

  async vectorSearch(input: ChunkVectorSearchInput): Promise<ChunkIndexHit[]> {
    if (input.vector.length !== KNOWLEDGE_VECTOR_DIMENSION) {
      return [];
    }
    if (input.knowledgeItemIds.length === 0) return [];
    const vector = formatVectorLiteral(
      assertValidVector(input.vector, KNOWLEDGE_VECTOR_DIMENSION),
    );
    const descriptorJson = JSON.stringify(descriptorSpace(input.descriptor));
    const idList = Prisma.join(
      input.knowledgeItemIds.map((id) => Prisma.sql`${id}::uuid`),
    );
    const rows = await this.prisma.$queryRaw<VectorRow[]>`
      SELECT
        c."id" AS "chunkId",
        c."knowledgeItemId" AS "knowledgeItemId",
        c."knowledgeVersion" AS "knowledgeVersion",
        c."content" AS "content",
        c."metadata" AS "metadata",
        (1 - (c."embedding" <=> CAST(${vector} AS vector)))::float AS "vectorScore"
      FROM "KnowledgeChunk" c
      JOIN "KnowledgeItem" k
        ON k."id" = c."knowledgeItemId"
       AND k."version" = c."knowledgeVersion"
       AND k."status" = 'APPROVED'
      WHERE c."isActive" = true
        AND c."embedding" IS NOT NULL
        AND c."embeddingDescriptor" @> CAST(${descriptorJson} AS jsonb)
        AND c."knowledgeItemId" IN (${idList})
        AND (k."validFrom" IS NULL OR k."validFrom" <= now())
        AND (k."validTo" IS NULL OR k."validTo" >= now())
      ORDER BY c."embedding" <=> CAST(${vector} AS vector)
      LIMIT ${input.limit}
    `;
    return rows.map((row) => ({
      chunkId: row.chunkId,
      knowledgeItemId: row.knowledgeItemId,
      knowledgeVersion: row.knowledgeVersion,
      content: row.content,
      metadata: asRecord(row.metadata),
      vectorScore: row.vectorScore,
    }));
  }

  async lexicalSearch(
    input: ChunkLexicalSearchInput,
  ): Promise<ChunkIndexHit[]> {
    if (input.knowledgeItemIds.length === 0) return [];
    const normalizedQuery = lexicalQuery(input.query);
    if (!normalizedQuery) return [];
    const pattern = `%${normalizedQuery}%`;
    const idList = Prisma.join(
      input.knowledgeItemIds.map((id) => Prisma.sql`${id}::uuid`),
    );
    const rows = await this.prisma.$queryRaw<LexicalRow[]>`
      SELECT
        c."id" AS "chunkId",
        c."knowledgeItemId" AS "knowledgeItemId",
        c."knowledgeVersion" AS "knowledgeVersion",
        c."content" AS "content",
        c."metadata" AS "metadata",
        GREATEST(
          ts_rank_cd(
            to_tsvector('simple', c."normalizedContent"),
            plainto_tsquery('simple', ${normalizedQuery})
          ),
          CASE WHEN c."normalizedContent" ILIKE ${pattern} THEN 0.5::real ELSE 0::real END
        )::float AS "lexicalScore"
      FROM "KnowledgeChunk" c
      JOIN "KnowledgeItem" k
        ON k."id" = c."knowledgeItemId"
       AND k."version" = c."knowledgeVersion"
       AND k."status" = 'APPROVED'
      WHERE c."isActive" = true
        AND c."knowledgeItemId" IN (${idList})
        AND (
          to_tsvector('simple', c."normalizedContent") @@ plainto_tsquery('simple', ${normalizedQuery})
          OR c."normalizedContent" ILIKE ${pattern}
        )
        AND (k."validFrom" IS NULL OR k."validFrom" <= now())
        AND (k."validTo" IS NULL OR k."validTo" >= now())
      ORDER BY "lexicalScore" DESC, c."updatedAt" DESC
      LIMIT ${input.limit}
    `;
    return rows.map((row) => ({
      chunkId: row.chunkId,
      knowledgeItemId: row.knowledgeItemId,
      knowledgeVersion: row.knowledgeVersion,
      content: row.content,
      metadata: asRecord(row.metadata),
      lexicalScore: row.lexicalScore,
    }));
  }
}

function descriptorSpace(descriptor: EmbeddingDescriptor) {
  return {
    provider: descriptor.provider,
    model: descriptor.model,
    dimension: descriptor.dimension,
    normalized: descriptor.normalized,
    version: descriptor.version,
  };
}
