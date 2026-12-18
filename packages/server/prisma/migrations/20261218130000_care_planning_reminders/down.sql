-- Manual rollback for 20261218130000_care_planning_reminders (issue #26).
-- Run only after stopping writes. Enum shrink aborts (no data loss) if
-- notifications/drafts still use CARE_REMINDER, SAFETY_ALERT or CARE_PLAN;
-- delete/convert those rows first. After a manual rollback also remove the
-- _prisma_migrations row:
--   DELETE FROM "_prisma_migrations"
--   WHERE "migration_name" = '20261218130000_care_planning_reminders';

BEGIN;

DROP TABLE IF EXISTS "CareTask";
DROP TABLE IF EXISTS "CarePlan";
DROP TABLE IF EXISTS "CareTemplate";

DROP TYPE IF EXISTS "CareTaskStatus";
DROP TYPE IF EXISTS "CarePlanStatus";
DROP TYPE IF EXISTS "CareTemplateStatus";

-- NotificationCategory: remove CARE_REMINDER, SAFETY_ALERT
ALTER TYPE "NotificationCategory" RENAME TO "NotificationCategory_old";
CREATE TYPE "NotificationCategory" AS ENUM ('WEATHER_ALERT', 'DIAGNOSIS_RESULT', 'CAPTURE_SAVED', 'SYSTEM');
ALTER TABLE "Notification"
  ALTER COLUMN "category" TYPE "NotificationCategory"
  USING "category"::text::"NotificationCategory";
DROP TYPE "NotificationCategory_old";

-- CaptureEntityType: remove CARE_PLAN
ALTER TYPE "CaptureEntityType" RENAME TO "CaptureEntityType_old";
CREATE TYPE "CaptureEntityType" AS ENUM ('SITE', 'PRODUCTION_UNIT', 'EVENT_LOG', 'FARM_PROFILE');
ALTER TABLE "EntityDraft"
  ALTER COLUMN "entityType" TYPE "CaptureEntityType"
  USING "entityType"::text::"CaptureEntityType";
DROP TYPE "CaptureEntityType_old";

COMMIT;
