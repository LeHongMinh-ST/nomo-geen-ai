import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  serviceUnavailable,
} from '../../../shared/errors/domain-error.js';
import type { EmbeddingDescriptor } from '../../../shared/vector/embedding.types.js';
import { assertValidVector } from '../../../shared/vector/vector.util.js';
import type {
  ActiveChunkStatus,
  ChunkIndexHit,
  ChunkLexicalSearchInput,
  ChunkVectorSearchInput,
  KnowledgeChunkIndexPort,
  UpsertKnowledgeChunksInput,
} from '../domain/knowledge-search.port.js';
import { KNOWLEDGE_VECTOR_DIMENSION } from '../domain/knowledge-search.port.js';
import { PrismaKnowledgeChunkIndex } from './prisma-knowledge-chunk.index.js';

interface QdrantPoint {
  id: string;
  vector: number[];
  payload: Record<string, unknown>;
}

interface QdrantSearchResponse {
  result?: Array<{
    id: string | number;
    score: number;
    payload?: Record<string, unknown> | null;
  }>;
}

interface QdrantCollectionResponse {
  result?: {
    config?: {
      params?: {
        vectors?:
          | { size?: number; distance?: string }
          | Record<string, unknown>;
      };
    };
  };
}

interface SyncRow {
  knowledgeItemId: string;
  knowledgeVersion: number;
  chunkIndex: number;
  content: string;
  contentHash: string;
  embedding: string;
  embeddingDescriptor: string;
  metadata: string;
}

interface SyncCursor {
  knowledgeItemId: string;
  knowledgeVersion: number;
}

@Injectable()
export class QdrantKnowledgeChunkIndex implements KnowledgeChunkIndexPort {
  private readonly logger = new Logger(QdrantKnowledgeChunkIndex.name);
  private readonly relational: PrismaKnowledgeChunkIndex;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly collection: string;
  private readonly timeoutMs: number;
  private collectionReady?: Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.relational = new PrismaKnowledgeChunkIndex(prisma);
    const baseUrl = config.get<string>('QDRANT_URL');
    if (!baseUrl) {
      throw serviceUnavailable(
        'QDRANT_NOT_CONFIGURED',
        'VECTOR_STORE=qdrant cần cấu hình QDRANT_URL.',
      );
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = config.get<string>('QDRANT_API_KEY');
    this.collection =
      config.get<string>('QDRANT_COLLECTION') ?? 'knowledge_chunks';
    this.timeoutMs = config.get<number>('QDRANT_TIMEOUT_MS') ?? 10_000;
  }

  async upsertChunks(
    input: UpsertKnowledgeChunksInput,
  ): Promise<{ chunks: number }> {
    const result = await this.relational.upsertChunks(input);
    await this.writeQdrant(input);
    return result;
  }

  async deactivateItem(knowledgeItemId: string): Promise<void> {
    await this.relational.deactivateItem?.(knowledgeItemId);
    await this.ensureCollection();
    await this.request(
      'POST',
      `/collections/${this.collection}/points/delete?wait=true`,
      {
        filter: {
          must: [{ key: 'knowledgeItemId', match: { value: knowledgeItemId } }],
        },
      },
    );
  }

  async vectorSearch(input: ChunkVectorSearchInput): Promise<ChunkIndexHit[]> {
    if (input.vector.length !== KNOWLEDGE_VECTOR_DIMENSION) return [];
    if (input.knowledgeItemIds.length === 0) return [];
    await this.ensureCollection();
    const vector = assertValidVector(
      input.vector,
      KNOWLEDGE_VECTOR_DIMENSION,
      'vector',
    );
    const must: unknown[] = [
      {
        key: 'knowledgeItemId',
        match: { any: input.knowledgeItemIds },
      },
      { key: 'isActive', match: { value: true } },
      {
        key: 'descriptorProvider',
        match: { value: input.descriptor.provider },
      },
      { key: 'descriptorModel', match: { value: input.descriptor.model } },
      {
        key: 'descriptorDimension',
        match: { value: input.descriptor.dimension },
      },
      {
        key: 'descriptorNormalized',
        match: { value: input.descriptor.normalized },
      },
      {
        key: 'descriptorVersion',
        match: { value: input.descriptor.version },
      },
    ];
    const response = await this.request<QdrantSearchResponse>(
      'POST',
      `/collections/${this.collection}/points/search`,
      {
        vector,
        limit: input.limit,
        with_payload: true,
        filter: { must },
      },
    );
    const hits: ChunkIndexHit[] = [];
    for (const point of response.body?.result ?? []) {
      const payload = point.payload ?? {};
      const knowledgeItemId =
        typeof payload.knowledgeItemId === 'string'
          ? payload.knowledgeItemId
          : '';
      const knowledgeVersion = Number(payload.knowledgeVersion);
      const content =
        typeof payload.content === 'string' ? payload.content : '';
      if (!knowledgeItemId || !Number.isFinite(knowledgeVersion) || !content) {
        continue;
      }
      hits.push({
        chunkId: String(point.id),
        knowledgeItemId,
        knowledgeVersion,
        content,
        metadata:
          payload.metadata &&
          typeof payload.metadata === 'object' &&
          !Array.isArray(payload.metadata)
            ? (payload.metadata as Record<string, unknown>)
            : {},
        vectorScore: point.score,
      });
    }
    return hits;
  }

  async lexicalSearch(
    input: ChunkLexicalSearchInput,
  ): Promise<ChunkIndexHit[]> {
    // MVP Qdrant adapter keeps PostgreSQL FTS/trigram as the lexical leg of RRF.
    return this.relational.lexicalSearch(input);
  }

  async getActiveStatus(knowledgeItemId: string): Promise<ActiveChunkStatus> {
    return this.relational.getActiveStatus
      ? this.relational.getActiveStatus(knowledgeItemId)
      : { chunks: 0, chunkerVersions: [] };
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    try {
      await this.ensureCollection();
      const response = await this.request<QdrantCollectionResponse>(
        'GET',
        `/collections/${this.collection}`,
      );
      const vectors = response.body?.result?.config?.params?.vectors;
      const size =
        vectors && !Array.isArray(vectors) && 'size' in vectors
          ? Number((vectors as { size?: unknown }).size)
          : undefined;
      return {
        ok: size === undefined || size === KNOWLEDGE_VECTOR_DIMENSION,
        ...(size !== undefined && size !== KNOWLEDGE_VECTOR_DIMENSION
          ? { message: `Qdrant collection size=${size}, yêu cầu 1024.` }
          : {}),
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async syncFromRelational(
    options: { dryRun?: boolean; limit?: number; cursor?: string } = {},
  ): Promise<{
    items: number;
    chunks: number;
    dryRun: boolean;
    done: boolean;
    nextCursor: string | null;
  }> {
    const limit = Math.max(1, Math.min(options.limit ?? 10_000, 100_000));
    const cursor = options.cursor ? decodeSyncCursor(options.cursor) : null;
    const cursorItemId = cursor?.knowledgeItemId ?? null;
    const cursorVersion = cursor?.knowledgeVersion ?? 0;
    const page = await this.prisma.$queryRaw<SyncCursor[]>`
      SELECT DISTINCT c."knowledgeItemId", c."knowledgeVersion"
      FROM "KnowledgeChunk" c
      JOIN "KnowledgeItem" k
        ON k."id" = c."knowledgeItemId"
       AND k."version" = c."knowledgeVersion"
       AND k."status" = 'APPROVED'
      WHERE c."isActive" = true
        AND c."embedding" IS NOT NULL
        AND (
          ${cursorItemId}::uuid IS NULL
          OR (c."knowledgeItemId", c."knowledgeVersion") >
             (${cursorItemId}::uuid, ${cursorVersion}::int)
        )
      ORDER BY c."knowledgeItemId", c."knowledgeVersion"
      LIMIT ${limit + 1}
    `;
    const hasMore = page.length > limit;
    const selected = hasMore ? page.slice(0, limit) : page;
    if (selected.length === 0) {
      return {
        items: 0,
        chunks: 0,
        dryRun: Boolean(options.dryRun),
        done: true,
        nextCursor: null,
      };
    }
    const itemKeys = Prisma.join(
      selected.map(
        (item) =>
          Prisma.sql`(${item.knowledgeItemId}::uuid, ${item.knowledgeVersion})`,
      ),
    );
    const rows = await this.prisma.$queryRaw<SyncRow[]>`
      SELECT
        c."knowledgeItemId",
        c."knowledgeVersion",
        c."chunkIndex",
        c."content",
        c."contentHash",
        c."embedding"::text AS "embedding",
        c."embeddingDescriptor"::text AS "embeddingDescriptor",
        c."metadata"::text AS "metadata"
      FROM "KnowledgeChunk" c
      JOIN "KnowledgeItem" k
        ON k."id" = c."knowledgeItemId"
       AND k."version" = c."knowledgeVersion"
       AND k."status" = 'APPROVED'
      WHERE c."isActive" = true
        AND c."embedding" IS NOT NULL
        AND (c."knowledgeItemId", c."knowledgeVersion") IN (${itemKeys})
      ORDER BY c."knowledgeItemId", c."knowledgeVersion", c."chunkIndex"
    `;
    const groups = new Map<string, UpsertKnowledgeChunksInput>();
    for (const row of rows) {
      let descriptor: EmbeddingDescriptor;
      let metadata: Record<string, unknown>;
      let vector: number[];
      try {
        descriptor = JSON.parse(row.embeddingDescriptor) as EmbeddingDescriptor;
        metadata = JSON.parse(row.metadata) as Record<string, unknown>;
        vector = assertValidVector(
          JSON.parse(row.embedding) as unknown,
          KNOWLEDGE_VECTOR_DIMENSION,
          'embedding',
        );
      } catch {
        this.logger.warn(
          `Bỏ qua chunk không hợp lệ khi sync Qdrant: ${row.knowledgeItemId}@${row.knowledgeVersion}#${row.chunkIndex}`,
        );
        continue;
      }
      const key = `${row.knowledgeItemId}:${row.knowledgeVersion}:${row.embeddingDescriptor}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          knowledgeItemId: row.knowledgeItemId,
          knowledgeVersion: row.knowledgeVersion,
          descriptor,
          chunks: [],
        };
        groups.set(key, group);
      }
      group.chunks.push({
        chunkIndex: row.chunkIndex,
        text: row.content,
        contentHash: row.contentHash,
        vector,
        metadata,
      });
    }
    if (!options.dryRun) {
      for (const group of groups.values()) {
        await this.writeQdrant(group);
      }
    }
    const last = selected[selected.length - 1];
    return {
      items: groups.size,
      chunks: [...groups.values()].reduce(
        (sum, group) => sum + group.chunks.length,
        0,
      ),
      dryRun: Boolean(options.dryRun),
      done: !hasMore,
      nextCursor: hasMore && last ? encodeSyncCursor(last) : null,
    };
  }

  private async writeQdrant(input: UpsertKnowledgeChunksInput): Promise<void> {
    if (input.descriptor.dimension !== KNOWLEDGE_VECTOR_DIMENSION) {
      throw serviceUnavailable(
        'EMBEDDING_SPACE_MISMATCH',
        `Qdrant chỉ hỗ trợ vector ${KNOWLEDGE_VECTOR_DIMENSION} chiều.`,
      );
    }
    await this.ensureCollection();
    const points: QdrantPoint[] = input.chunks.map((chunk) => {
      const vector = assertValidVector(
        chunk.vector,
        KNOWLEDGE_VECTOR_DIMENSION,
        'embedding',
      );
      const id = qdrantPointId(
        input.knowledgeItemId,
        input.knowledgeVersion,
        chunk.chunkIndex,
        chunk.contentHash,
      );
      return {
        id,
        vector,
        payload: {
          chunkId: id,
          knowledgeItemId: input.knowledgeItemId,
          knowledgeVersion: input.knowledgeVersion,
          chunkIndex: chunk.chunkIndex,
          content: chunk.text,
          contentHash: chunk.contentHash,
          metadata: chunk.metadata ?? {},
          isActive: true,
          descriptorProvider: input.descriptor.provider,
          descriptorModel: input.descriptor.model,
          descriptorDimension: input.descriptor.dimension,
          descriptorNormalized: input.descriptor.normalized,
          descriptorVersion: input.descriptor.version,
        },
      };
    });
    if (points.length > 0) {
      await this.request(
        'PUT',
        `/collections/${this.collection}/points?wait=true`,
        { points },
      );
    }
    await this.request(
      'POST',
      `/collections/${this.collection}/points/delete?wait=true`,
      {
        filter: {
          must: [
            {
              key: 'knowledgeItemId',
              match: { value: input.knowledgeItemId },
            },
            {
              key: 'knowledgeVersion',
              match: { value: input.knowledgeVersion },
            },
          ],
          must_not: [{ has_id: points.map((point) => point.id) }],
        },
      },
    );
  }

  private ensureCollection(): Promise<void> {
    if (!this.collectionReady) {
      this.collectionReady = this.ensureCollectionInternal().catch((error) => {
        this.collectionReady = undefined;
        throw error;
      });
    }
    return this.collectionReady;
  }

  private async ensureCollectionInternal(): Promise<void> {
    const existing = await this.request<QdrantCollectionResponse>(
      'GET',
      `/collections/${this.collection}`,
      undefined,
      404,
    );
    if (existing.status !== 404) {
      const vectors = existing.body?.result?.config?.params?.vectors;
      const size =
        vectors && !Array.isArray(vectors) && 'size' in vectors
          ? Number((vectors as { size?: unknown }).size)
          : undefined;
      if (size !== undefined && size !== KNOWLEDGE_VECTOR_DIMENSION) {
        throw serviceUnavailable(
          'QDRANT_COLLECTION_MISMATCH',
          `Qdrant collection ${this.collection} có size=${size}, yêu cầu ${KNOWLEDGE_VECTOR_DIMENSION}.`,
        );
      }
      return;
    }
    await this.request('PUT', `/collections/${this.collection}`, {
      vectors: { size: KNOWLEDGE_VECTOR_DIMENSION, distance: 'Cosine' },
    });
    const indexFields: Array<[string, string]> = [
      ['knowledgeItemId', 'keyword'],
      ['knowledgeVersion', 'integer'],
      ['isActive', 'bool'],
      ['descriptorProvider', 'keyword'],
      ['descriptorModel', 'keyword'],
      ['descriptorDimension', 'integer'],
      ['descriptorNormalized', 'bool'],
      ['descriptorVersion', 'keyword'],
    ];
    for (const [field_name, field_schema] of indexFields) {
      try {
        await this.request(
          'PUT',
          `/collections/${this.collection}/index?wait=true`,
          { field_name, field_schema },
        );
      } catch (error) {
        this.logger.warn(
          `Không tạo được payload index ${field_name} cho Qdrant: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    allowStatus?: number,
  ): Promise<{ status: number; body: T | null }> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          ...(this.apiKey ? { 'api-key': this.apiKey } : {}),
          'Content-Type': 'application/json',
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw serviceUnavailable('QDRANT_TIMEOUT', 'Qdrant phản hồi quá lâu.');
      }
      throw serviceUnavailable(
        'QDRANT_UNAVAILABLE',
        'Không kết nối được Qdrant.',
      );
    }
    if (allowStatus !== undefined && response.status === allowStatus) {
      return { status: response.status, body: null };
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw serviceUnavailable(
        'QDRANT_REQUEST_FAILED',
        `Qdrant ${method} ${path} trả ${response.status}: ${text.slice(0, 240)}`,
      );
    }
    if (response.status === 204) return { status: 204, body: null };
    const text = await response.text();
    return {
      status: response.status,
      body: text.trim() ? (JSON.parse(text) as T) : null,
    };
  }
}

function qdrantPointId(
  knowledgeItemId: string,
  version: number,
  chunkIndex: number,
  contentHash: string,
): string {
  const hex = createHash('sha256')
    .update(`${knowledgeItemId}:${version}:${chunkIndex}:${contentHash}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function encodeSyncCursor(cursor: SyncCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

function decodeSyncCursor(value: string): SyncCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
  } catch {
    parsed = null;
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('knowledgeItemId' in parsed) ||
    typeof parsed.knowledgeItemId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      parsed.knowledgeItemId,
    ) ||
    !('knowledgeVersion' in parsed) ||
    typeof parsed.knowledgeVersion !== 'number' ||
    !Number.isInteger(parsed.knowledgeVersion) ||
    parsed.knowledgeVersion < 1
  ) {
    throw badRequest(
      'QDRANT_SYNC_CURSOR_INVALID',
      'Cursor sync Qdrant không hợp lệ.',
    );
  }
  return {
    knowledgeItemId: parsed.knowledgeItemId,
    knowledgeVersion: parsed.knowledgeVersion,
  };
}
