-- Issues #52/#54/#55: household profile fields + conversational capture entity.

ALTER TYPE "CaptureEntityType" ADD VALUE 'HOUSEHOLD_PROFILE';

ALTER TABLE "Household"
  ADD COLUMN "goals" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "sensitiveGroups" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Backfill legacy safetyProfile.groups into the canonical column once.
UPDATE "Household"
SET "sensitiveGroups" = ARRAY(
  SELECT jsonb_array_elements_text("safetyProfile" -> 'groups')
)
WHERE jsonb_typeof("safetyProfile" -> 'groups') = 'array';

-- Legacy demo localities used codes that were replaced by the 2025 two-level
-- catalog. Map them to the current GSO ward codes where unambiguous.
UPDATE "Household" SET "communeCode" = '00004' WHERE "provinceCode" = '01' AND "communeCode" IN ('00001', '00004');
UPDATE "Household" SET "communeCode" = '26743' WHERE "provinceCode" = '79' AND "communeCode" IN ('26734', '26743');
UPDATE "Household" SET "communeCode" = '20242' WHERE "provinceCode" = '48' AND "communeCode" = '20194';
UPDATE "Household" SET "communeCode" = '31135' WHERE "provinceCode" = '92' AND "communeCode" = '31168';
