-- Manual rollback for 20261218090000_farm_profile_memory (issue #24).
-- Run only after stopping writes. Enum shrink aborts (no data loss) if rows
-- still use VUON or FARM_PROFILE, so delete/convert those rows first.
-- After a manual rollback also remove the _prisma_migrations row:
--   DELETE FROM "_prisma_migrations"
--   WHERE "migration_name" = '20261218090000_farm_profile_memory';

BEGIN;

ALTER TABLE "EntityDraft"
  DROP COLUMN IF EXISTS "targetId",
  DROP COLUMN IF EXISTS "baseVersion";

ALTER TABLE "CaptureSession"
  DROP COLUMN IF EXISTS "conversationId";

ALTER TABLE "Farm"
  DROP CONSTRAINT IF EXISTS "Farm_active_location_check";

ALTER TABLE "Farm"
  DROP COLUMN IF EXISTS "areaM2",
  DROP COLUMN IF EXISTS "purpose",
  DROP COLUMN IF EXISTS "soilType",
  DROP COLUMN IF EXISTS "soilNotes",
  DROP COLUMN IF EXISTS "baselineInputNote",
  DROP COLUMN IF EXISTS "expectedStartAt",
  DROP COLUMN IF EXISTS "waterSource",
  DROP COLUMN IF EXISTS "profileProvenance",
  DROP COLUMN IF EXISTS "profileVersion",
  DROP COLUMN IF EXISTS "updatedBy";

ALTER TABLE "ProductionUnit"
  DROP COLUMN IF EXISTS "areaM2",
  DROP COLUMN IF EXISTS "plantCount";

ALTER TABLE "ProductionUnit"
  ALTER COLUMN "catalogStatus" SET DEFAULT 'VERIFIED';

ALTER TABLE "Household"
  DROP COLUMN IF EXISTS "safetyProfile",
  DROP COLUMN IF EXISTS "reminderEnabled",
  DROP COLUMN IF EXISTS "quietHoursStart",
  DROP COLUMN IF EXISTS "quietHoursEnd";

-- CaptureEntityType: remove FARM_PROFILE
ALTER TYPE "CaptureEntityType" RENAME TO "CaptureEntityType_new";
CREATE TYPE "CaptureEntityType" AS ENUM ('SITE', 'PRODUCTION_UNIT', 'EVENT_LOG');
ALTER TABLE "EntityDraft"
  ALTER COLUMN "entityType" TYPE "CaptureEntityType"
  USING "entityType"::text::"CaptureEntityType";
DROP TYPE "CaptureEntityType_new";

-- SiteType: remove VUON
ALTER TYPE "SiteType" RENAME TO "SiteType_new";
CREATE TYPE "SiteType" AS ENUM ('LUONG', 'CHAU', 'GIAN', 'NHA_MANG', 'RUONG', 'CHUONG', 'AO');
ALTER TABLE "Site"
  ALTER COLUMN "type" TYPE "SiteType"
  USING "type"::text::"SiteType";
DROP TYPE "SiteType_new";

COMMIT;
