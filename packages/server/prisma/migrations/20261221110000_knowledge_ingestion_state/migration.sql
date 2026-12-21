-- Issue #72: durable RAG ingestion state per KnowledgeItem@version,
-- admin audit log for embedding reindex, and at most one active chunk per
-- item/version/chunkIndex.

CREATE TYPE "KnowledgeIngestionStatus" AS ENUM (
    'PENDING',
    'INGESTING',
    'EMBEDDED',
    'FAILED',
    'SKIPPED'
);

CREATE TABLE "KnowledgeIngestionState" (
    "id" UUID NOT NULL,
    "knowledgeItemId" UUID NOT NULL,
    "knowledgeVersion" INTEGER NOT NULL,
    "status" "KnowledgeIngestionStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(1000),
    "chunkerVersion" VARCHAR(80),
    "embeddingDescriptor" JSONB,
    "embeddedAt" TIMESTAMP(3),
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeIngestionState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "KnowledgeIngestionState_knowledgeItemId_knowledgeVersion_key"
    ON "KnowledgeIngestionState"("knowledgeItemId", "knowledgeVersion");

CREATE INDEX "KnowledgeIngestionState_status_updatedAt_idx"
    ON "KnowledgeIngestionState"("status", "updatedAt");

ALTER TABLE "KnowledgeIngestionState"
    ADD CONSTRAINT "KnowledgeIngestionState_knowledgeItemId_fkey"
    FOREIGN KEY ("knowledgeItemId") REFERENCES "KnowledgeItem"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "KnowledgeAuditLog" (
    "id" UUID NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "actorId" UUID NOT NULL,
    "actorRole" VARCHAR(20) NOT NULL,
    "targetId" UUID,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "KnowledgeAuditLog_action_createdAt_idx"
    ON "KnowledgeAuditLog"("action", "createdAt");

CREATE INDEX "KnowledgeAuditLog_actorId_createdAt_idx"
    ON "KnowledgeAuditLog"("actorId", "createdAt");

-- Keep only the newest active chunk if legacy data already had duplicates,
-- then enforce the invariant at the database boundary.
WITH ranked AS (
    SELECT
        "id",
        row_number() OVER (
            PARTITION BY "knowledgeItemId", "knowledgeVersion", "chunkIndex"
            ORDER BY "updatedAt" DESC, "createdAt" DESC, "id" DESC
        ) AS "rn"
    FROM "KnowledgeChunk"
    WHERE "isActive" = true
)
UPDATE "KnowledgeChunk" c
SET "isActive" = false, "updatedAt" = now()
FROM ranked r
WHERE c."id" = r."id" AND r."rn" > 1;

CREATE UNIQUE INDEX "KnowledgeChunk_active_item_version_chunk_key"
    ON "KnowledgeChunk"("knowledgeItemId", "knowledgeVersion", "chunkIndex")
    WHERE "isActive" = true;
