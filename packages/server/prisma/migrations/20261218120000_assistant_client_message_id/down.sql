-- Manual rollback for 20261218120000_assistant_client_message_id (issue #25).
-- Run only after stopping writes. After a manual rollback also remove the
-- _prisma_migrations row:
--   DELETE FROM "_prisma_migrations"
--   WHERE "migration_name" = '20261218120000_assistant_client_message_id';

BEGIN;

DROP INDEX IF EXISTS "ConversationMessage_conversationId_clientMessageId_key";

ALTER TABLE "ConversationMessage"
  DROP COLUMN IF EXISTS "clientMessageId";

COMMIT;
