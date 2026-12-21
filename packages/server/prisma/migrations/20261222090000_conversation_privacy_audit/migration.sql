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
