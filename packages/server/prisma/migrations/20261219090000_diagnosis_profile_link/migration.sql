-- Issue #28: link DiagnosisCase to farm profile/conversation and knowledge versions.

-- DiagnosisCase: household farm links, origin conversation, selected candidate and idempotency
ALTER TABLE "DiagnosisCase"
  ADD COLUMN "unitId" UUID,
  ADD COLUMN "siteId" UUID,
  ADD COLUMN "originConversationId" UUID,
  ADD COLUMN "selectedCandidateId" UUID,
  ADD COLUMN "idempotencyKey" VARCHAR(160);

CREATE UNIQUE INDEX "DiagnosisCase_householdId_idempotencyKey_key"
  ON "DiagnosisCase"("householdId", "idempotencyKey");
CREATE INDEX "DiagnosisCase_householdId_unitId_idx"
  ON "DiagnosisCase"("householdId", "unitId");

-- DiagnosisFeedback: one current feedback row per (case, household).
-- Deduplicate legacy rows first, keeping the newest feedback per pair.
WITH ranked AS (
  SELECT "id",
         ROW_NUMBER() OVER (
           PARTITION BY "caseId", "householdId"
           ORDER BY "createdAt" DESC, "id" DESC
         ) AS rn
  FROM "DiagnosisFeedback"
)
DELETE FROM "DiagnosisFeedback" AS fb
USING ranked
WHERE fb."id" = ranked."id"
  AND ranked.rn > 1;

CREATE UNIQUE INDEX "DiagnosisFeedback_caseId_householdId_key"
  ON "DiagnosisFeedback"("caseId", "householdId");

-- PestDiseaseProfile: versioned link to the matching KnowledgeItem.
ALTER TABLE "PestDiseaseProfile"
  ADD COLUMN "knowledgeItemId" UUID,
  ADD COLUMN "knowledgeVersion" INTEGER;

CREATE INDEX "PestDiseaseProfile_knowledgeItemId_idx"
  ON "PestDiseaseProfile"("knowledgeItemId");

-- Conservative backfill: link only an unambiguous 1:1 candidate pair where
-- knowledge item and profile have the same status, overlap species scope and
-- one title contains the other's commonName. Ambiguous/orphan rows stay NULL
-- so existing profiles remain usable without guessing a knowledge source.
WITH candidate_pairs AS (
  SELECT p."id" AS profile_id,
         k."id" AS item_id,
         k."version" AS item_version,
         COUNT(*) OVER (PARTITION BY p."id") AS profile_match_count,
         COUNT(*) OVER (PARTITION BY k."id") AS item_match_count
  FROM "PestDiseaseProfile" AS p
  JOIN "KnowledgeItem" AS k
    ON k."kind" = 'PEST_DISEASE'
   AND k."status" = p."status"
   AND jsonb_typeof(k."scope" -> 'speciesIds') = 'array'
   AND jsonb_typeof(p."speciesIds") = 'array'
   AND length(btrim(p."commonName")) > 0
   AND length(btrim(k."title")) > 0
   AND (
     lower(k."title") LIKE '%' || lower(btrim(p."commonName")) || '%'
     OR lower(btrim(p."commonName")) LIKE '%' || lower(k."title") || '%'
   )
   AND EXISTS (
     SELECT 1
     FROM jsonb_array_elements_text(k."scope" -> 'speciesIds') AS ks(species)
     JOIN jsonb_array_elements_text(p."speciesIds") AS ps(species)
       ON ks.species = ps.species
   )
)
UPDATE "PestDiseaseProfile" AS p
SET "knowledgeItemId" = c.item_id,
    "knowledgeVersion" = c.item_version
FROM candidate_pairs AS c
 WHERE p."id" = c.profile_id
  AND c.profile_match_count = 1
  AND c.item_match_count = 1
  AND p."knowledgeItemId" IS NULL;
