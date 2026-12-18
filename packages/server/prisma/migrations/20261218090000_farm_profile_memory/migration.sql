-- Farm profile + household memory (issue #24)

-- Extend enums (new values are not referenced by data writes in this migration)
ALTER TYPE "SiteType" ADD VALUE 'VUON';
ALTER TYPE "CaptureEntityType" ADD VALUE 'FARM_PROFILE';

-- Household: safety profile + reminder/quiet-hours configuration
ALTER TABLE "Household"
  ADD COLUMN "safetyProfile" JSONB,
  ADD COLUMN "reminderEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "quietHoursStart" VARCHAR(5),
  ADD COLUMN "quietHoursEnd" VARCHAR(5);

-- Farm: structured garden profile, provenance and optimistic version
ALTER TABLE "Farm"
  ADD COLUMN "areaM2" DOUBLE PRECISION,
  ADD COLUMN "purpose" VARCHAR(160),
  ADD COLUMN "soilType" VARCHAR(80),
  ADD COLUMN "soilNotes" TEXT,
  ADD COLUMN "baselineInputNote" TEXT,
  ADD COLUMN "expectedStartAt" TIMESTAMP(3),
  ADD COLUMN "waterSource" VARCHAR(80),
  ADD COLUMN "profileProvenance" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "profileVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "updatedBy" UUID;

-- Backfill ACTIVE farms missing a location from their household location.
-- Legacy rows may store blank strings instead of NULL, so treat blanks as missing.
UPDATE "Farm" AS f
SET "provinceCode" = COALESCE(
      NULLIF(btrim(f."provinceCode"), ''),
      NULLIF(btrim(h."provinceCode"), '')
    ),
    "communeCode" = COALESCE(
      NULLIF(btrim(f."communeCode"), ''),
      NULLIF(btrim(h."communeCode"), '')
    )
FROM "Household" AS h
WHERE f."householdId" = h."id"
  AND f."status" = 'ACTIVE'
  AND (
    f."provinceCode" IS NULL
    OR btrim(f."provinceCode") = ''
    OR f."communeCode" IS NULL
    OR btrim(f."communeCode") = ''
  );

-- Fail with an actionable message before adding the CHECK constraint when
-- legacy data has no usable location in either the farm or its household.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Farm"
    WHERE "status" = 'ACTIVE'
      AND (
        "provinceCode" IS NULL
        OR btrim("provinceCode") = ''
        OR "communeCode" IS NULL
        OR btrim("communeCode") = ''
      )
  ) THEN
    RAISE EXCEPTION 'Farm_active_location_check precheck failed: ACTIVE farms still have missing/blank provinceCode or communeCode after household backfill';
  END IF;
END $$;

-- Enforce location requirement for ACTIVE farms at database level as well
ALTER TABLE "Farm"
  ADD CONSTRAINT "Farm_active_location_check"
  CHECK (
    "status" <> 'ACTIVE'
    OR (
      "provinceCode" IS NOT NULL
      AND btrim("provinceCode") <> ''
      AND "communeCode" IS NOT NULL
      AND btrim("communeCode") <> ''
    )
  );

-- ProductionUnit: area/plant count + unverified-by-default catalog status
ALTER TABLE "ProductionUnit"
  ADD COLUMN "areaM2" DOUBLE PRECISION,
  ADD COLUMN "plantCount" INTEGER;

ALTER TABLE "ProductionUnit"
  ALTER COLUMN "catalogStatus" SET DEFAULT 'UNVERIFIED';

-- Existing rows created without a catalog species must not stay VERIFIED
UPDATE "ProductionUnit"
SET "catalogStatus" = 'UNVERIFIED'
WHERE "speciesId" IS NULL;

-- CaptureSession: optional conversation link
ALTER TABLE "CaptureSession"
  ADD COLUMN "conversationId" UUID;

-- EntityDraft: optimistic target reference for UPDATE bundles
ALTER TABLE "EntityDraft"
  ADD COLUMN "targetId" UUID,
  ADD COLUMN "baseVersion" INTEGER;
