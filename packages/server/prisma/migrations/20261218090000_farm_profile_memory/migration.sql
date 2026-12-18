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

-- Backfill ACTIVE farms missing a location from their household location
UPDATE "Farm" AS f
SET "provinceCode" = COALESCE(f."provinceCode", h."provinceCode"),
    "communeCode" = COALESCE(f."communeCode", h."communeCode")
FROM "Household" AS h
WHERE f."householdId" = h."id"
  AND f."status" = 'ACTIVE'
  AND (f."provinceCode" IS NULL OR f."communeCode" IS NULL);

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
