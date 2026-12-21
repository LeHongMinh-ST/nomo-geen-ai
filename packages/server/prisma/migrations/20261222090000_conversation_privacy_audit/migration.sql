-- P5.2 privacy & audit: actor attribution + policy/prompt/kb versions.
ALTER TABLE "Conversation" ADD COLUMN "accountId" UUID;
ALTER TABLE "AiAnswerLog" ADD COLUMN "accountId" UUID;
ALTER TABLE "AiAnswerLog" ADD COLUMN "policyVersion" VARCHAR(80);
ALTER TABLE "AiCallLog" ADD COLUMN "policyVersion" VARCHAR(80);
ALTER TABLE "AiCallLog" ADD COLUMN "kbVersion" VARCHAR(120);
ALTER TABLE "EntityDraft" ADD COLUMN "householdId" UUID;
ALTER TABLE "EntityDraft" ADD COLUMN "accountId" UUID;
ALTER TABLE "CaptureCommit" ADD COLUMN "accountId" UUID;
ALTER TABLE "CaptureCommit" ADD COLUMN "policyVersion" VARCHAR(80);
ALTER TABLE "CaptureCommit" ADD COLUMN "promptVersion" VARCHAR(80);
ALTER TABLE "CaptureCommit" ADD COLUMN "kbVersion" VARCHAR(120);

-- Backfill ownership/actor from existing relations. Version columns without
-- a trustworthy historical source (AiAnswerLog/AiCallLog policy/kb) stay NULL.
UPDATE "Conversation" c
SET "accountId" = h."ownerAccountId"
FROM "Household" h
WHERE c."householdId" = h."id" AND c."accountId" IS NULL;

UPDATE "AiAnswerLog" a
SET "accountId" = c."accountId"
FROM "Conversation" c
WHERE a."conversationId" = c."id" AND a."accountId" IS NULL;

UPDATE "AiAnswerLog" a
SET "accountId" = h."ownerAccountId"
FROM "Household" h
WHERE a."householdId" = h."id" AND a."accountId" IS NULL;

UPDATE "EntityDraft" d
SET "householdId" = s."householdId",
    "accountId" = s."accountId"
FROM "CaptureSession" s
WHERE d."sessionId" = s."id"
  AND (d."householdId" IS NULL OR d."accountId" IS NULL);

UPDATE "CaptureCommit" cc
SET "accountId" = s."accountId",
    "policyVersion" = COALESCE(cc."policyVersion", s."providerVersions"->>'policyVersion'),
    "promptVersion" = COALESCE(cc."promptVersion", s."providerVersions"->>'promptVersion'),
    "kbVersion" = COALESCE(cc."kbVersion", s."providerVersions"->>'kbVersion')
FROM "CaptureSession" s
WHERE cc."sessionId" = s."id"
  AND (
    cc."accountId" IS NULL
    OR cc."policyVersion" IS NULL
    OR cc."promptVersion" IS NULL
    OR cc."kbVersion" IS NULL
  );
