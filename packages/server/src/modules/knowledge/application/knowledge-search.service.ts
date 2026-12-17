import { Inject, Injectable } from '@nestjs/common';
import type { KnowledgeItem } from '@prisma/client';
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
  type KnowledgeScope,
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
  type KnowledgeSearchPort,
  type KnowledgeSearchQuery,
  type KnowledgeSearchResult,
  type RetrievedKnowledgeChunk,
} from '../domain/knowledge-search.port.js';

interface RankedCandidate {
  chunk: RetrievedKnowledgeChunk;
}

@Injectable()
export class KnowledgeSearchService implements KnowledgeSearchPort {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
    @Inject(KNOWLEDGE_CHUNK_INDEX_PORT)
    private readonly index: KnowledgeChunkIndexPort,
    @Inject(EMBEDDING_PORT)
    private readonly embedding: EmbeddingPort,
    @Inject(RERANKER_PORT)
    private readonly reranker: RerankerPort,
  ) {}

  async search(query: KnowledgeSearchQuery): Promise<KnowledgeSearchResult> {
    const approved = await this.repo.findApprovedItems();
    const now = new Date();
    const allowed = approved.filter((item) => {
      if (item.validFrom && item.validFrom > now) return false;
      if (item.validTo && item.validTo < now) return false;
      return scopeMatches(item.scope as KnowledgeScope, {
        speciesId: query.speciesId,
        regionCode: query.regionCode,
        question: query.question,
      });
    });
    if (allowed.length === 0) {
      return { chunks: [], kbVersion: 'none', retrievalMode: 'lexical' };
    }
    const byId = new Map(allowed.map((item) => [item.id, item] as const));
    const itemIds = allowed.map((item) => item.id);
    const limit = query.limit ?? 5;
    const candidateLimit = Math.max(20, limit * 4);

    let embeddingResult: EmbeddingResult | undefined;
    try {
      embeddingResult = await this.embedding.embed({
        texts: [query.question],
        purpose: 'query',
      });
    } catch {
      embeddingResult = undefined;
    }

    let vectorHits: ChunkIndexHit[] = [];
    let lexicalHits: ChunkIndexHit[] = [];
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
      }
    }
    try {
      lexicalHits = await this.index.lexicalSearch({
        query: query.question,
        knowledgeItemIds: itemIds,
        limit: candidateLimit,
      });
    } catch {
      lexicalHits = [];
    }

    if (vectorHits.length === 0 && lexicalHits.length === 0) {
      return this.fallbackSearch(query, allowed, limit);
    }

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
      candidates.push({
        chunk: {
          chunkId: hit.chunkId,
          knowledgeItemId: item.id,
          version: item.version,
          title: item.title,
          summary: item.summary,
          excerpt: hit.content,
          kind: item.kind,
          metadata: hit.metadata,
          score,
          vectorScore,
          lexicalScore,
        },
      });
    }
    candidates.sort(
      (left, right) => (right.chunk.score ?? 0) - (left.chunk.score ?? 0),
    );

    if (candidates.length === 0) {
      return this.fallbackSearch(query, allowed, limit);
    }

    if (candidates.length > 1) {
      try {
        const reranked = await this.reranker.rerank({
          query: query.question,
          documents: candidates.map((candidate) => candidate.chunk.excerpt),
          topK: limit,
        });
        const reordered: RankedCandidate[] = [];
        for (const index of reranked.indices) {
          const candidate = candidates[index];
          if (candidate) reordered.push(candidate);
        }
        if (reordered.length > 0) {
          candidates = reordered;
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
    return {
      chunks,
      kbVersion: buildKbVersion(chunks),
      retrievalMode,
    };
  }

  private fallbackSearch(
    query: KnowledgeSearchQuery,
    allowed: KnowledgeItem[],
    limit: number,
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
      score,
    }));
    return {
      chunks,
      kbVersion: buildKbVersion(chunks),
      retrievalMode: 'fallback',
    };
  }
}

function buildKbVersion(chunks: RetrievedKnowledgeChunk[]): string {
  if (chunks.length === 0) return 'none';
  const versions = new Set(
    chunks.map((chunk) => `${chunk.knowledgeItemId}@${chunk.version}`),
  );
  return [...versions].join('|');
}
