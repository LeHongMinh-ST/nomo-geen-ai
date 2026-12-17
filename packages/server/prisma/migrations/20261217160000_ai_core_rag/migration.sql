-- CreateExtension
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateTable
CREATE TABLE "KnowledgeChunk" (
    "id" UUID NOT NULL,
    "knowledgeItemId" UUID NOT NULL,
    "knowledgeVersion" INTEGER NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "normalizedContent" TEXT NOT NULL,
    "contentHash" VARCHAR(64) NOT NULL,
    "embedding" vector(1024),
    "embeddingDescriptor" JSONB NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiCallLog" (
    "id" UUID NOT NULL,
    "requestId" VARCHAR(120) NOT NULL,
    "useCase" VARCHAR(80) NOT NULL,
    "routeId" VARCHAR(80),
    "provider" VARCHAR(80) NOT NULL,
    "model" VARCHAR(160) NOT NULL,
    "promptVersion" VARCHAR(80),
    "householdId" UUID,
    "conversationId" UUID,
    "diagnosisCaseId" UUID,
    "status" VARCHAR(30) NOT NULL,
    "errorCode" VARCHAR(80),
    "latencyMs" INTEGER NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "costUsd" DECIMAL(12,6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiCallLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeChunk_knowledgeItemId_knowledgeVersion_chunkIndex_contentHash_key" ON "KnowledgeChunk"("knowledgeItemId", "knowledgeVersion", "chunkIndex", "contentHash");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_knowledgeItemId_knowledgeVersion_isActive_idx" ON "KnowledgeChunk"("knowledgeItemId", "knowledgeVersion", "isActive");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_isActive_idx" ON "KnowledgeChunk"("isActive");

-- CreateIndex
CREATE INDEX "KnowledgeChunk_embedding_hnsw_idx" ON "KnowledgeChunk" USING hnsw ("embedding" vector_cosine_ops);

-- CreateIndex
CREATE INDEX "KnowledgeChunk_normalizedContent_trgm_idx" ON "KnowledgeChunk" USING gin ("normalizedContent" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "KnowledgeChunk_content_fts_idx" ON "KnowledgeChunk" USING gin (to_tsvector('simple', "normalizedContent"));

-- CreateIndex
CREATE INDEX "AiCallLog_householdId_createdAt_idx" ON "AiCallLog"("householdId", "createdAt");

-- CreateIndex
CREATE INDEX "AiCallLog_useCase_createdAt_idx" ON "AiCallLog"("useCase", "createdAt");

-- CreateIndex
CREATE INDEX "AiCallLog_provider_status_createdAt_idx" ON "AiCallLog"("provider", "status", "createdAt");
