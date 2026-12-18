-- Rollback for 20261218140000_safety_decision (destructive).

DROP TRIGGER IF EXISTS "SafetyCheck_append_only" ON "SafetyCheck";
DROP FUNCTION IF EXISTS "safety_check_immutable"();

DROP TABLE IF EXISTS "SafetyCheck";
DROP TABLE IF EXISTS "SafetyWindow";
DROP TABLE IF EXISTS "StandardsCriteria";
DROP TABLE IF EXISTS "ProductTargetUse";
DROP TABLE IF EXISTS "Product";

DROP TYPE IF EXISTS "SafetyVerdict";
DROP TYPE IF EXISTS "SafetyCheckType";
DROP TYPE IF EXISTS "SafetyWindowStatus";
DROP TYPE IF EXISTS "OutputType";

-- PostgreSQL cannot remove enum values in place; recreate EventType without
-- FERTILIZING/PESTICIDE_APPLICATION. Rollback removes rows using these values.
DELETE FROM "EventLog" WHERE "eventType" IN ('FERTILIZING', 'PESTICIDE_APPLICATION');
ALTER TYPE "EventType" RENAME TO "EventType_safety_old";
CREATE TYPE "EventType" AS ENUM (
    'PLANTING',
    'WATERING',
    'WEEDING',
    'PRUNING',
    'MANUAL_PEST_REMOVAL',
    'OBSERVATION'
);
ALTER TABLE "EventLog" ALTER COLUMN "eventType" TYPE "EventType" USING ("eventType"::text::"EventType");
DROP TYPE "EventType_safety_old";
