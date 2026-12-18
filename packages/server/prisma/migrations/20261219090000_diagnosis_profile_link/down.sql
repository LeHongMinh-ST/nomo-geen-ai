-- Manual rollback for 20261219090000_diagnosis_profile_link (issue #28).
-- Run only after stopping writes. After a manual rollback also remove the
-- _prisma_migrations row:
--   DELETE FROM "_prisma_migrations"
--   WHERE "migration_name" = '20261219090000_diagnosis_profile_link';

BEGIN;

DROP INDEX IF EXISTS "PestDiseaseProfile_knowledgeItemId_idx";
ALTER TABLE "PestDiseaseProfile"
  DROP COLUMN IF EXISTS "knowledgeVersion",
  DROP COLUMN IF EXISTS "knowledgeItemId";

DROP INDEX IF EXISTS "DiagnosisFeedback_caseId_householdId_key";

DROP INDEX IF EXISTS "DiagnosisCase_householdId_unitId_idx";
DROP INDEX IF EXISTS "DiagnosisCase_householdId_idempotencyKey_key";
ALTER TABLE "DiagnosisCase"
  DROP COLUMN IF EXISTS "idempotencyKey",
  DROP COLUMN IF EXISTS "selectedCandidateId",
  DROP COLUMN IF EXISTS "originConversationId",
  DROP COLUMN IF EXISTS "siteId",
  DROP COLUMN IF EXISTS "unitId";

COMMIT;
