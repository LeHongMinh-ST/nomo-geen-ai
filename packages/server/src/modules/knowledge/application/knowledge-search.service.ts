import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { KnowledgeItem } from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import type {
  EmbeddingPort,
  EmbeddingResult,
  RerankerPort,
} from '../../ai-gateway/domain/ai.ports.js';
import {
  EMBEDDING_PORT,
  RERANKER_PORT,
} from '../../ai-gateway/domain/ai.tokens.js';
import {
  chatTextOfContent,
  isKnowledgeItemEffective,
  isKnowledgeNamedIn,
  type KnowledgeScope,
  type KnowledgeSource,
  relevanceScore,
  scopeMatches,
  scopeSpecificity,
} from '../domain/knowledge.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import {
  type ChunkIndexHit,
  KNOWLEDGE_CHUNK_INDEX_PORT,
  KNOWLEDGE_VECTOR_DIMENSION,
  type KnowledgeChunkIndexPort,
  type KnowledgeSearchDiagnostics,
  type KnowledgeSearchPort,
  type KnowledgeSearchQuery,
  type KnowledgeSearchResult,
  type RetrievedKnowledgeChunk,
} from '../domain/knowledge-search.port.js';

function isInQueryScope(
  item: { title: string; content: unknown; scope: unknown },
  query: KnowledgeSearchQuery,
): boolean {
  const scope = item.scope as KnowledgeScope;
  const region = {
    regionCode: query.regionCode,
    communeCode: query.communeCode,
    question: query.question,
  };
  const matchesAny = (speciesIds: string[]) =>
    speciesIds.some((speciesId) =>
      scopeMatches(scope, { ...region, speciesId }),
    );
  if (!scope.speciesIds?.length) return scopeMatches(scope, region);
  if (query.speciesIds?.length) return matchesAny(query.speciesIds);
  if (query.unknownSpecies) return false;
  return (
    matchesAny(query.likelySpeciesIds ?? []) ||
    (scopeMatches({ ...scope, speciesIds: undefined }, region) &&
      isKnowledgeNamedIn(query.question, item))
  );
}

interface RankedCandidate {
  chunk: RetrievedKnowledgeChunk;
}

@Injectable()
export class KnowledgeSearchService implements KnowledgeSearchPort {
  private readonly logger = new Logger(KnowledgeSearchService.name);

  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
    @Inject(KNOWLEDGE_CHUNK_INDEX_PORT)
    private readonly index: KnowledgeChunkIndexPort,
    @Inject(EMBEDDING_PORT)
    private readonly embedding: EmbeddingPort,
    @Inject(RERANKER_PORT)
    private readonly reranker: RerankerPort,
    @Optional() @Inject(CLOCK) private readonly clock?: Clock,
  ) {}

  async search(query: KnowledgeSearchQuery): Promise<KnowledgeSearchResult> {
    const startedAt = Date.now();
    const approved = await this.repo.findApprovedItems();
    const now = this.clock?.now() ?? new Date();
    const allowed = approved.filter((item) => {
      if (item.status !== 'APPROVED') return false;
      if (!isKnowledgeItemEffective(item, now)) return false;
      return isInQueryScope(item, query);
    });
    if (allowed.length === 0) {
      return {
        chunks: [],
        kbVersion: 'none',
        retrievalMode: 'lexical',
        fallbackReason: 'NO_APPROVED_KNOWLEDGE',
        diagnostics: {
          vectorHits: 0,
          lexicalHits: 0,
          rerankApplied: false,
          fallbackReason: 'NO_APPROVED_KNOWLEDGE',
        },
      };
    }
    const byId = new Map(allowed.map((item) => [item.id, item] as const));
    const itemIds = allowed.map((item) => item.id);
    const limit = query.limit ?? 5;
    const candidateLimit = Math.max(20, limit * 4);

    let embeddingResult: EmbeddingResult | undefined;
    let fallbackReason: string | undefined;
    try {
      embeddingResult = await this.embedding.embed({
        texts: [query.question],
        purpose: 'query',
      });
    } catch (error) {
      fallbackReason =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : 'EMBEDDING_UNAVAILABLE';
      embeddingResult = undefined;
    }

    let vectorHits: ChunkIndexHit[] = [];
    let lexicalHits: ChunkIndexHit[] = [];
    let rerankApplied = false;
    const queryVector = embeddingResult?.vectors[0];
    if (
      queryVector &&
      embeddingResult &&
      embeddingResult.descriptor.dimension === KNOWLEDGE_VECTOR_DIMENSION
    ) {
      try {
        vectorHits = await this.index.vectorSearch({
          vector: queryVector,
          descriptor: embeddingResult.descriptor,
          knowledgeItemIds: itemIds,
          limit: candidateLimit,
        });
      } catch {
        vectorHits = [];
        fallbackReason = fallbackReason ?? 'VECTOR_ERROR';
      }
    } else if (embeddingResult) {
      fallbackReason = 'EMBEDDING_SPACE_MISMATCH';
    }
    try {
      lexicalHits = await this.index.lexicalSearch({
        query: query.question,
        knowledgeItemIds: itemIds,
        limit: candidateLimit,
      });
    } catch {
      lexicalHits = [];
      fallbackReason = fallbackReason ?? 'LEXICAL_ERROR';
    }

    const diagnosticsBase = {
      vectorHits: vectorHits.length,
      lexicalHits: lexicalHits.length,
      ...(embeddingResult
        ? { embeddingDescriptor: embeddingResult.descriptor }
        : {}),
    } satisfies Omit<KnowledgeSearchDiagnostics, 'rerankApplied'>;
    if (vectorHits.length === 0 && lexicalHits.length === 0) {
      const reason = fallbackReason ?? 'NO_CHUNKS';
      return this.fallbackSearch(
        query,
        allowed,
        limit,
        reason,
        {
          ...diagnosticsBase,
          rerankApplied: false,
          fallbackReason: reason,
        },
        startedAt,
      );
    }

    const specificityByItem = new Map(
      allowed.map((item) => [
        item.id,
        scopeSpecificity(item.scope as KnowledgeScope),
      ]),
    );
    const fused = new Map<
      string,
      {
        hit: ChunkIndexHit;
        score: number;
        vectorScore?: number;
        lexicalScore?: number;
      }
    >();
    vectorHits.forEach((hit, position) => {
      const previous = fused.get(hit.chunkId);
      fused.set(hit.chunkId, {
        hit: previous?.hit ?? hit,
        score: (previous?.score ?? 0) + 1 / (60 + position + 1),
        vectorScore: hit.vectorScore,
        lexicalScore: previous?.lexicalScore,
      });
    });
    lexicalHits.forEach((hit, position) => {
      const previous = fused.get(hit.chunkId);
      fused.set(hit.chunkId, {
        hit: previous?.hit ?? hit,
        score: (previous?.score ?? 0) + 1 / (60 + position + 1),
        vectorScore: previous?.vectorScore,
        lexicalScore: hit.lexicalScore,
      });
    });

    let candidates: RankedCandidate[] = [];
    for (const { hit, score, vectorScore, lexicalScore } of fused.values()) {
      const item = byId.get(hit.knowledgeItemId);
      if (!item || item.version !== hit.knowledgeVersion) continue;
      const specificity = specificityByItem.get(item.id) ?? 40;
      const regionBoost = regionPriorityBoost(
        specificity,
        lexicalScore ?? vectorScore ?? 0,
      );
      candidates.push({
        chunk: {
          chunkId: hit.chunkId,
          knowledgeItemId: item.id,
          version: item.version,
          title: item.title,
          summary: item.summary,
          excerpt: hit.content,
          kind: item.kind,
          status: item.status,
          sources: asSources(item.sources),
          scope: asScope(item.scope),
          updatedAt: isoDate(item.updatedAt),
          metadata: hit.metadata,
          score: score + regionBoost,
          vectorScore,
          lexicalScore,
        },
      });
    }
    candidates.sort(
      (left, right) => (right.chunk.score ?? 0) - (left.chunk.score ?? 0),
    );

    if (candidates.length === 0) {
      return this.fallbackSearch(
        query,
        allowed,
        limit,
        'NO_MATCHING_CHUNKS',
        {
          ...diagnosticsBase,
          rerankApplied: false,
          fallbackReason: 'NO_MATCHING_CHUNKS',
        },
        startedAt,
      );
    }

    if (candidates.length > 1) {
      try {
        const reranked = await this.reranker.rerank({
          query: query.question,
          documents: candidates.map((candidate) => candidate.chunk.excerpt),
          topK: limit,
        });
        const scored = reranked.indices
          .map((index) => {
            const candidate = candidates[index];
            if (!candidate) return null;
            const specificity =
              specificityByItem.get(candidate.chunk.knowledgeItemId) ?? 40;
            return {
              candidate,
              relevance:
                (reranked.scores?.[index] ?? 0) +
                regionPriorityBoost(
                  specificity,
                  candidate.chunk.lexicalScore ??
                    candidate.chunk.vectorScore ??
                    0,
                ),
            };
          })
          .filter(
            (
              entry,
            ): entry is { candidate: RankedCandidate; relevance: number } =>
              entry !== null,
          );
        if (scored.length > 0) {
          scored.sort((left, right) => right.relevance - left.relevance);
          candidates = scored.map((entry) => entry.candidate);
          rerankApplied = true;
        }
      } catch {
        // Rerank là lớp tối ưu, không được làm hỏng retrieval.
      }
    }

    const chunks = candidates
      .slice(0, limit)
      .map((candidate) => candidate.chunk);
    const retrievalMode: KnowledgeSearchResult['retrievalMode'] =
      vectorHits.length > 0 && lexicalHits.length > 0
        ? 'hybrid'
        : vectorHits.length > 0
          ? 'vector'
          : 'lexical';
    const diagnostics: KnowledgeSearchDiagnostics = {
      ...diagnosticsBase,
      rerankApplied,
      ...(fallbackReason ? { fallbackReason } : {}),
    };
    if (process.env.NODE_ENV !== 'test') {
      this.logger.debug(
        JSON.stringify({
          event: 'rag.search',
          retrievalMode,
          vectorHits: vectorHits.length,
          lexicalHits: lexicalHits.length,
          rerankApplied,
          fallbackReason: fallbackReason ?? null,
          model: embeddingResult?.descriptor.model ?? null,
          embeddingDescriptor: embeddingResult?.descriptor ?? null,
          latencyMs: Date.now() - startedAt,
          kbVersion: buildKbVersion(chunks),
        }),
      );
    }
    return {
      chunks,
      kbVersion: buildKbVersion(chunks),
      retrievalMode,
      ...(fallbackReason ? { fallbackReason } : {}),
      diagnostics,
    };
  }

  private fallbackSearch(
    query: KnowledgeSearchQuery,
    allowed: KnowledgeItem[],
    limit: number,
    fallbackReason: string,
    diagnostics: KnowledgeSearchDiagnostics,
    startedAt = Date.now(),
  ): KnowledgeSearchResult {
    const ranked = allowed
      .map((item) => ({
        item,
        score: relevanceScore(query.question, {
          title: item.title,
          summary: item.summary,
          content: item.content,
        }),
        specificity: scopeSpecificity(item.scope as KnowledgeScope),
      }))
      .filter((entry) => entry.score > 0)
      .sort(
        (left, right) =>
          right.score - left.score ||
          left.specificity - right.specificity ||
          right.item.version - left.item.version,
      )
      .slice(0, limit);
    const chunks: RetrievedKnowledgeChunk[] = ranked.map(({ item, score }) => ({
      chunkId: `legacy:${item.id}@${item.version}`,
      knowledgeItemId: item.id,
      version: item.version,
      title: item.title,
      summary: item.summary,
      excerpt: `${item.summary}\n${chatTextOfContent(item.content)}`.trim(),
      kind: item.kind,
      status: item.status,
      sources: asSources(item.sources),
      scope: asScope(item.scope),
      updatedAt: isoDate(item.updatedAt),
      score,
    }));
    if (process.env.NODE_ENV !== 'test') {
      this.logger.debug(
        JSON.stringify({
          event: 'rag.search',
          retrievalMode: 'fallback',
          vectorHits: diagnostics.vectorHits,
          lexicalHits: diagnostics.lexicalHits,
          rerankApplied: false,
          fallbackReason,
          model: diagnostics.embeddingDescriptor?.model ?? null,
          embeddingDescriptor: diagnostics.embeddingDescriptor ?? null,
          latencyMs: Date.now() - startedAt,
          kbVersion: buildKbVersion(chunks),
        }),
      );
    }
    return {
      chunks,
      kbVersion: buildKbVersion(chunks),
      retrievalMode: 'fallback',
      fallbackReason,
      diagnostics: { ...diagnostics, fallbackReason },
    };
  }
}

function asScope(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Small additive boost so narrower region scope breaks near-ties in lexical
 * relevance (commune > province > national) without overriding a clearly
 * better match. Region is a tie-breaker, not a replacement for relevance.
 */
function regionPriorityBoost(
  specificity: number,
  lexicalScore: number,
): number {
  // Specificity bands: commune -5..0, province 15..20, national 35..40.
  const tier = specificity < 10 ? 2 : specificity < 30 ? 1 : 0;
  return tier * 0.0004 * lexicalScore;
}

function asSources(value: unknown): KnowledgeSource[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const sources: KnowledgeSource[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.title !== 'string' || !record.title.trim()) continue;
    sources.push({
      title: record.title.trim(),
      ...(typeof record.url === 'string' ? { url: record.url } : {}),
      ...(typeof record.publisher === 'string'
        ? { publisher: record.publisher }
        : {}),
      ...(typeof record.accessedAt === 'string'
        ? { accessedAt: record.accessedAt }
        : {}),
    });
  }
  return sources.length > 0 ? sources : undefined;
}

function isoDate(value: unknown): string | undefined {
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' ? value : undefined;
}

function buildKbVersion(chunks: RetrievedKnowledgeChunk[]): string {
  if (chunks.length === 0) return 'none';
  const versions = new Set(
    chunks.map((chunk) => `${chunk.knowledgeItemId}@${chunk.version}`),
  );
  return [...versions].join('|');
}
