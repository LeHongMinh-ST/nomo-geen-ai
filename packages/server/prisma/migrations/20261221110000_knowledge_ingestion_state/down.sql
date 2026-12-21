-- Manual rollback for 20261221110000_knowledge_ingestion_state.
-- Run only after stopping API/outbox workers. Chunks are not deleted; only
-- the partial unique index and ingestion state/audit tables are removed.
-- After a manual rollback also remove the _prisma_migrations row:
--   DELETE FROM "_prisma_migrations"
--   WHERE "migration_name" = '20261221110000_knowledge_ingestion_state';

BEGIN;

DROP INDEX IF EXISTS "KnowledgeChunk_active_item_version_chunk_key";

DROP INDEX IF EXISTS "KnowledgeAuditLog_actorId_createdAt_idx";
DROP INDEX IF EXISTS "KnowledgeAuditLog_action_createdAt_idx";
DROP TABLE IF EXISTS "KnowledgeAuditLog";

DROP INDEX IF EXISTS "KnowledgeIngestionState_status_updatedAt_idx";
DROP INDEX IF EXISTS "KnowledgeIngestionState_knowledgeItemId_knowledgeVersion_key";
DROP TABLE IF EXISTS "KnowledgeIngestionState";

DROP TYPE IF EXISTS "KnowledgeIngestionStatus";

COMMIT;
