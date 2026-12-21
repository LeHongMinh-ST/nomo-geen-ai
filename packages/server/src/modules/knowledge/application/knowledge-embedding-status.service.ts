import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { notFound } from '../../../shared/errors/domain-error.js';
import { AiRoutingConfigService } from '../../ai-gateway/infrastructure/config/ai-routing.config.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../domain/knowledge.events.js';
import {
  KNOWLEDGE_CHUNK_INDEX_PORT,
  type KnowledgeChunkIndexPort,
} from '../domain/knowledge-search.port.js';

export interface KnowledgeEmbeddingStatus {
  configured: boolean;
  reason?: string;
  provider?: string;
  model?: string;
  dimension?: number;
  inputType?: 'document' | 'query' | 'none';
  inputTypeAware?: boolean;
  normalized?: boolean;
  version?: string;
  routePrimary: string | null;
  route: { documents?: string; queries?: string };
  approvedItems: number;
  itemsWithActiveChunks: number;
  itemsMissingChunks: number;
  activeChunks: number;
  vectorChunks: number;
  lastEmbeddedAt: string | null;
  lastError: string | null;
}

export type KnowledgeItemEmbeddingStatus =
  'EMBEDDED' | 'PENDING' | 'INGESTING' | 'FAILED' | 'SKIPPED' | 'NOT_APPROVED';

export interface KnowledgeItemEmbeddingView {
  knowledgeItemId: string;
  version: number;
  status: KnowledgeItemEmbeddingStatus;
  chunks: number;
  chunkerVersions: string[];
  attempts: number;
  lastError: string | null;
  lastEventStatus: string | null;
}

export interface KnowledgeEmbeddingHealth {
  vectorStore: 'pgvector' | 'qdrant';
  index: {
    ok: boolean;
    hnsw: boolean;
    fts: boolean;
    trgm: boolean;
    message?: string;
  };
  status: KnowledgeEmbeddingStatus;
}

interface AggregateRow {
  activeChunks: number;
  vectorChunks: number;
  itemsWithActiveChunks: number;
  lastEmbeddedAt: Date | string | null;
}

interface IndexRow {
  indexname: string;
}

@Injectable()
export class KnowledgeEmbeddingStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly routingConfig: AiRoutingConfigService,
    private readonly config: ConfigService,
    @Optional()
    @Inject(KNOWLEDGE_CHUNK_INDEX_PORT)
    private readonly index?: KnowledgeChunkIndexPort,
  ) {}

  async getStatus(): Promise<KnowledgeEmbeddingStatus> {
    const routing = this.routingConfig.routing;
    const docRoute = routing.routes['rag.embed.documents'];
    const queryRoute = routing.routes['rag.embed.queries'];
    const docProvider = docRoute
      ? routing.providers.find((provider) => provider.id === docRoute.primary)
      : undefined;
    const queryProvider = queryRoute
      ? routing.providers.find((provider) => provider.id === queryRoute.primary)
      : undefined;
    const embedding = docProvider?.embedding;
    let reason: string | undefined;
    if (!docRoute || !queryRoute) {
      reason = 'EMBEDDING_ROUTE_NOT_CONFIGURED';
    } else if (!docProvider || !queryProvider) {
      reason = 'EMBEDDING_PROVIDER_NOT_CONFIGURED';
    } else if (
      !docProvider.capabilities.includes('embedding.document') ||
      !queryProvider.capabilities.includes('embedding.query')
    ) {
      reason = 'EMBEDDING_CAPABILITY_MISMATCH';
    } else if (embedding?.dimension !== 1024) {
      reason = 'EMBEDDING_SPACE_MISMATCH';
    }
    const configured = !reason;

    const [approvedItems, aggregate, latestFailure] = await Promise.all([
      this.prisma.knowledgeItem.count({ where: { status: 'APPROVED' } }),
      this.prisma.$queryRaw<AggregateRow[]>`
        SELECT
          COUNT(c."id")::int AS "activeChunks",
          COUNT(c."id") FILTER (WHERE c."embedding" IS NOT NULL)::int AS "vectorChunks",
          COUNT(DISTINCT c."knowledgeItemId")::int AS "itemsWithActiveChunks",
          MAX(c."updatedAt") FILTER (WHERE c."embedding" IS NOT NULL) AS "lastEmbeddedAt"
        FROM "KnowledgeChunk" c
        JOIN "KnowledgeItem" k
          ON k."id" = c."knowledgeItemId"
         AND k."version" = c."knowledgeVersion"
         AND k."status" = 'APPROVED'
        WHERE c."isActive" = true
      `,
      this.prisma.outboxEvent.findFirst({
        where: {
          type: KNOWLEDGE_INGESTION_EVENT,
          lastError: { not: null },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const stats = aggregate[0];
    const activeChunks = Number(stats?.activeChunks ?? 0);
    const vectorChunks = Number(stats?.vectorChunks ?? 0);
    const itemsWithActiveChunks = Number(stats?.itemsWithActiveChunks ?? 0);
    const lastEmbeddedAt = stats?.lastEmbeddedAt
      ? new Date(stats.lastEmbeddedAt).toISOString()
      : null;
    const inputTypeAware = embedding
      ? (embedding.inputTypeAware ?? docProvider?.kind === 'voyage')
      : undefined;
    return {
      configured,
      ...(reason ? { reason } : {}),
      ...(docProvider ? { provider: docProvider.id } : {}),
      ...(docProvider ? { model: docProvider.model } : {}),
      ...(embedding ? { dimension: embedding.dimension } : {}),
      ...(embedding
        ? {
            inputTypeAware,
            inputType: inputTypeAware ? 'document' : 'none',
            normalized: embedding.normalized !== false,
            version: embedding.version ?? '1',
          }
        : {}),
      routePrimary: docRoute?.primary ?? null,
      route: {
        ...(docRoute ? { documents: docRoute.primary } : {}),
        ...(queryRoute ? { queries: queryRoute.primary } : {}),
      },
      approvedItems,
      itemsWithActiveChunks,
      itemsMissingChunks: Math.max(0, approvedItems - itemsWithActiveChunks),
      activeChunks,
      vectorChunks,
      lastEmbeddedAt,
      lastError: latestFailure?.lastError ?? null,
    };
  }

  async getItemStatus(
    knowledgeItemId: string,
  ): Promise<KnowledgeItemEmbeddingView> {
    const item = await this.prisma.knowledgeItem.findUnique({
      where: { id: knowledgeItemId },
    });
    if (!item) {
      throw notFound('KNOWLEDGE_NOT_FOUND', 'Không tìm thấy tri thức.');
    }
    const active = this.index?.getActiveStatus
      ? await this.index.getActiveStatus(knowledgeItemId)
      : { chunks: 0, chunkerVersions: [] };
    const event = await this.prisma.outboxEvent.findFirst({
      where: { type: KNOWLEDGE_INGESTION_EVENT, aggregateId: knowledgeItemId },
      orderBy: { createdAt: 'desc' },
    });
    let status: KnowledgeItemEmbeddingStatus;
    if (item.status !== 'APPROVED') {
      status = item.status === 'RETIRED' ? 'SKIPPED' : 'NOT_APPROVED';
    } else if (event?.status === 'PROCESSING') {
      status = 'INGESTING';
    } else if (
      event?.status === 'DEAD' ||
      event?.status === 'FAILED' ||
      (event?.lastError && (event.attempts ?? 0) > 0)
    ) {
      status = 'FAILED';
    } else if (event?.status === 'PENDING') {
      status = 'PENDING';
    } else if (active.chunks > 0) {
      status = 'EMBEDDED';
    } else if (event?.status === 'DONE') {
      status = 'FAILED';
    } else {
      status = 'PENDING';
    }
    return {
      knowledgeItemId,
      version: item.version,
      status,
      chunks: active.chunks,
      chunkerVersions: active.chunkerVersions,
      attempts: event?.attempts ?? 0,
      lastError: event?.lastError ?? null,
      lastEventStatus: event?.status ?? null,
    };
  }

  async getHealth(): Promise<KnowledgeEmbeddingHealth> {
    const vectorStore =
      this.config.get<string>('VECTOR_STORE') === 'qdrant'
        ? 'qdrant'
        : 'pgvector';
    const [status, indexRows] = await Promise.all([
      this.getStatus(),
      this.prisma.$queryRaw<IndexRow[]>`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = current_schema()
          AND tablename = 'KnowledgeChunk'
      `,
    ]);
    const names = new Set(indexRows.map((row) => row.indexname));
    const hnsw = names.has('KnowledgeChunk_embedding_hnsw_idx');
    const fts = names.has('KnowledgeChunk_content_fts_idx');
    const trgm = names.has('KnowledgeChunk_normalizedContent_trgm_idx');
    let adapterHealth: { ok: boolean; message?: string } | undefined;
    if (vectorStore === 'qdrant' && this.index?.healthCheck) {
      try {
        adapterHealth = await this.index.healthCheck();
      } catch (error) {
        adapterHealth = {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    }
    return {
      vectorStore,
      index: {
        ok:
          vectorStore === 'qdrant'
            ? adapterHealth?.ok === true
            : hnsw && fts && trgm,
        hnsw,
        fts,
        trgm,
        ...(adapterHealth?.message ? { message: adapterHealth.message } : {}),
      },
      status,
    };
  }
}
