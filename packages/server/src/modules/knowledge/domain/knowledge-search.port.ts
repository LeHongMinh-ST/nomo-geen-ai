import type { EmbeddingDescriptor } from '../../../shared/vector/embedding.types.js';
import type { KnowledgeSource } from './knowledge.js';

export const KNOWLEDGE_SEARCH_PORT = Symbol('KNOWLEDGE_SEARCH_PORT');
export const KNOWLEDGE_CHUNK_INDEX_PORT = Symbol('KNOWLEDGE_CHUNK_INDEX_PORT');
export const KNOWLEDGE_VECTOR_DIMENSION = 1024;

export interface RetrievedKnowledgeChunk {
  chunkId: string;
  knowledgeItemId: string;
  version: number;
  title: string;
  summary: string;
  excerpt: string;
  kind: string;
  status?: string;
  sources?: KnowledgeSource[];
  scope?: Record<string, unknown>;
  updatedAt?: string;
  metadata?: Record<string, unknown>;
  score?: number;
  vectorScore?: number;
  lexicalScore?: number;
}

export interface KnowledgeSearchQuery {
  question: string;
  /** Species the question is about; other species' knowledge is excluded. */
  speciesIds?: string[];
  /**
   * Household species, used only when `speciesIds` is empty. Knowledge whose
   * own name appears in the question is then searchable too.
   */
  likelySpeciesIds?: string[];
  /** The question is about a species outside the catalog: use none of the above. */
  unknownSpecies?: boolean;
  /** Items the question is known to be about; the first in scope ranks first. */
  focusKnowledgeItemIds?: string[];
  regionCode?: string;
  communeCode?: string;
  limit?: number;
}

export interface KnowledgeSearchDiagnostics {
  vectorHits: number;
  lexicalHits: number;
  rerankApplied: boolean;
  embeddingDescriptor?: EmbeddingDescriptor;
  fallbackReason?: string;
}

export interface KnowledgeSearchResult {
  chunks: RetrievedKnowledgeChunk[];
  kbVersion: string;
  retrievalMode: 'hybrid' | 'vector' | 'lexical' | 'fallback';
  fallbackReason?: string;
  diagnostics?: KnowledgeSearchDiagnostics;
}

export interface KnowledgeSearchPort {
  /** Starts the slow part of a search that is likely to follow. */
  prepare?(question: string): void;
  search(query: KnowledgeSearchQuery): Promise<KnowledgeSearchResult>;
}

export interface KnowledgeChunkInput {
  chunkIndex: number;
  text: string;
  contentHash: string;
  vector: number[];
  metadata?: Record<string, unknown>;
}

export interface UpsertKnowledgeChunksInput {
  knowledgeItemId: string;
  knowledgeVersion: number;
  descriptor: EmbeddingDescriptor;
  chunks: KnowledgeChunkInput[];
}

export interface ChunkVectorSearchInput {
  vector: number[];
  descriptor: EmbeddingDescriptor;
  knowledgeItemIds: string[];
  limit: number;
}

export interface ChunkLexicalSearchInput {
  query: string;
  knowledgeItemIds: string[];
  limit: number;
}

export interface ChunkIndexHit {
  chunkId: string;
  knowledgeItemId: string;
  knowledgeVersion: number;
  content: string;
  metadata: Record<string, unknown>;
  vectorScore?: number;
  lexicalScore?: number;
}

export interface ActiveChunkStatus {
  chunks: number;
  chunkerVersions: string[];
}

export interface KnowledgeChunkIndexPort {
  upsertChunks(input: UpsertKnowledgeChunksInput): Promise<{ chunks: number }>;
  vectorSearch(input: ChunkVectorSearchInput): Promise<ChunkIndexHit[]>;
  lexicalSearch(input: ChunkLexicalSearchInput): Promise<ChunkIndexHit[]>;
  deactivateItem?(knowledgeItemId: string): Promise<void>;
  getActiveStatus?(knowledgeItemId: string): Promise<ActiveChunkStatus>;
  healthCheck?(): Promise<{ ok: boolean; message?: string }>;
}
