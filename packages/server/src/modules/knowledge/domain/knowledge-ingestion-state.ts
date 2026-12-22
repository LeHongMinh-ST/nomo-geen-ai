import type { EmbeddingDescriptor } from '../../../shared/vector/embedding.types.js';

export const KNOWLEDGE_INGESTION_STATUSES = [
  'PENDING',
  'INGESTING',
  'EMBEDDED',
  'FAILED',
  'SKIPPED',
] as const;

export type KnowledgeIngestionStatus =
  (typeof KNOWLEDGE_INGESTION_STATUSES)[number];

export interface KnowledgeIngestionStateSnapshot {
  knowledgeItemId: string;
  knowledgeVersion: number;
  status: KnowledgeIngestionStatus;
  attempts: number;
  lastError: string | null;
  chunkerVersion: string | null;
  embeddingDescriptor: EmbeddingDescriptor | null;
  embeddedAt: Date | null;
  lockedUntil: Date | null;
  updatedAt: Date;
}

export type ClaimIngestionResult = 'CLAIMED' | 'ALREADY_EMBEDDED' | 'LOCKED';

export interface ClaimIngestionInput {
  knowledgeItemId: string;
  knowledgeVersion: number;
  chunkerVersion: string;
  leaseMs: number;
  /** Reindex --force may re-embed an item already marked EMBEDDED. */
  allowEmbedded?: boolean;
}

export interface CompleteIngestionInput {
  knowledgeItemId: string;
  knowledgeVersion: number;
  chunkerVersion: string;
  embeddingDescriptor: EmbeddingDescriptor;
  embeddedAt: Date;
}

export const KNOWLEDGE_INGESTION_STATE_REPOSITORY = Symbol(
  'KNOWLEDGE_INGESTION_STATE_REPOSITORY',
);

export interface KnowledgeIngestionStateRepository {
  ensure(input: {
    knowledgeItemId: string;
    knowledgeVersion: number;
    chunkerVersion?: string;
  }): Promise<void>;
  claim(input: ClaimIngestionInput): Promise<ClaimIngestionResult>;
  complete(input: CompleteIngestionInput): Promise<void>;
  fail(input: {
    knowledgeItemId: string;
    knowledgeVersion: number;
    lastError: string;
  }): Promise<void>;
  skip(input: {
    knowledgeItemId: string;
    knowledgeVersion: number;
    chunkerVersion?: string;
  }): Promise<void>;
  find(
    knowledgeItemId: string,
    knowledgeVersion: number,
  ): Promise<KnowledgeIngestionStateSnapshot | null>;
  findLatestForItem(
    knowledgeItemId: string,
  ): Promise<KnowledgeIngestionStateSnapshot | null>;
}
