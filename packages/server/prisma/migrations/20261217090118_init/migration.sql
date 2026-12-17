-- CreateEnum
CREATE TYPE "AccountRole" AS ENUM ('USER', 'EDITOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'LOCKED', 'DELETED');

-- CreateEnum
CREATE TYPE "HouseholdStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM ('PRIVACY_POLICY', 'AI_PROCESSING', 'WEATHER_ALERTS');

-- CreateEnum
CREATE TYPE "KnowledgeStatus" AS ENUM ('DRAFT', 'REVIEW', 'APPROVED', 'RETIRED');

-- CreateEnum
CREATE TYPE "KnowledgeKind" AS ENUM ('GUIDE', 'PEST_DISEASE', 'SAFETY_NOTICE', 'CARE_NOTE');

-- CreateEnum
CREATE TYPE "ReferenceKind" AS ENUM ('SPECIES', 'PROVINCE', 'COMMUNE', 'ALIAS', 'UNIT');

-- CreateEnum
CREATE TYPE "UnansweredStatus" AS ENUM ('OPEN', 'TRIAGED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "ConversationStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "MessageModality" AS ENUM ('TEXT', 'VOICE', 'CHIP', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AnswerKind" AS ENUM ('GROUNDED', 'FALLBACK', 'ESCALATE', 'REFUSED');

-- CreateEnum
CREATE TYPE "FeedbackRating" AS ENUM ('USEFUL', 'NOT_USEFUL');

-- CreateEnum
CREATE TYPE "DiagnosisDomain" AS ENUM ('CROP', 'LIVESTOCK', 'AQUA');

-- CreateEnum
CREATE TYPE "DiagnosisStatus" AS ENUM ('DRAFT', 'QUALITY_CHECK', 'ANALYZING', 'COMPLETED', 'NEEDS_RETAKE', 'FAILED');

-- CreateEnum
CREATE TYPE "DiagnosisRating" AS ENUM ('HELPFUL', 'NOT_HELPFUL');

-- CreateEnum
CREATE TYPE "CaptureState" AS ENUM ('COLLECTING', 'CLARIFYING', 'CONFIRMING', 'COMMITTING', 'DONE', 'FAILED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "CaptureOperation" AS ENUM ('CREATE', 'UPDATE');

-- CreateEnum
CREATE TYPE "CaptureEntityType" AS ENUM ('SITE', 'PRODUCTION_UNIT', 'EVENT_LOG');

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('DRAFT', 'AWAITING_CONFIRM', 'COMMITTED', 'DISCARDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CaptureCommitStatus" AS ENUM ('COMMITTED', 'ROLLED_BACK', 'FAILED');

-- CreateEnum
CREATE TYPE "FarmType" AS ENUM ('GARDEN', 'HOUSEHOLD', 'OTHER');

-- CreateEnum
CREATE TYPE "SiteType" AS ENUM ('LUONG', 'CHAU', 'GIAN', 'NHA_MANG', 'RUONG', 'CHUONG', 'AO');

-- CreateEnum
CREATE TYPE "SiteStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ProductionDomain" AS ENUM ('CROP', 'LIVESTOCK', 'AQUA');

-- CreateEnum
CREATE TYPE "CatalogStatus" AS ENUM ('VERIFIED', 'UNVERIFIED');

-- CreateEnum
CREATE TYPE "ProductionStatus" AS ENUM ('ACTIVE', 'HARVESTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('PLANTING', 'WATERING', 'WEEDING', 'PRUNING', 'MANUAL_PEST_REMOVAL', 'OBSERVATION');

-- CreateEnum
CREATE TYPE "TimePrecision" AS ENUM ('EXACT', 'PERIOD', 'DAY');

-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('MANUAL', 'VOICE_CAPTURE', 'CONVERSATION_CAPTURE', 'IMPORT');

-- CreateEnum
CREATE TYPE "WeatherAlertType" AS ENUM ('HEAVY_RAIN', 'HEAT', 'COLD', 'STORM', 'OTHER');

-- CreateEnum
CREATE TYPE "WeatherSeverity" AS ENUM ('INFO', 'WATCH', 'WARNING', 'SEVERE');

-- CreateEnum
CREATE TYPE "WeatherAlertStatus" AS ENUM ('ACTIVE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "NewsStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('WEATHER_ALERT', 'DIAGNOSIS_RESULT', 'CAPTURE_SAVED', 'SYSTEM');

-- CreateEnum
CREATE TYPE "NotificationPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "MediaPurpose" AS ENUM ('DIAGNOSIS_PHOTO', 'CAPTURE_AUDIO', 'NEWS_COVER');

-- CreateEnum
CREATE TYPE "MediaStatus" AS ENUM ('PENDING_SCAN', 'READY', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED', 'DEAD');

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "type" VARCHAR(120) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "aggregateId" VARCHAR(80) NOT NULL,
    "householdId" UUID,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "lastError" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "loginIdentifier" VARCHAR(160) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "role" "AccountRole" NOT NULL DEFAULT 'USER',
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Household" (
    "id" UUID NOT NULL,
    "ownerAccountId" UUID NOT NULL,
    "displayName" VARCHAR(160) NOT NULL,
    "provinceCode" VARCHAR(10) NOT NULL,
    "communeCode" VARCHAR(10) NOT NULL,
    "textScale" VARCHAR(20) NOT NULL DEFAULT 'normal',
    "voiceEnabled" BOOLEAN NOT NULL DEFAULT true,
    "notifyWeather" BOOLEAN NOT NULL DEFAULT true,
    "notifyDiagnosis" BOOLEAN NOT NULL DEFAULT true,
    "notifyCapture" BOOLEAN NOT NULL DEFAULT true,
    "status" "HouseholdStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "tokenHash" VARCHAR(128) NOT NULL,
    "deviceLabel" VARCHAR(120),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consent" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "type" "ConsentType" NOT NULL,
    "version" VARCHAR(40) NOT NULL,
    "grantedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeItem" (
    "id" UUID NOT NULL,
    "kind" "KnowledgeKind" NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "summary" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "scope" JSONB NOT NULL,
    "sources" JSONB NOT NULL,
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "validFrom" TIMESTAMP(3),
    "validTo" TIMESTAMP(3),
    "supersedesId" UUID,
    "authorId" UUID NOT NULL,
    "approvedBy" UUID,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PestDiseaseProfile" (
    "id" UUID NOT NULL,
    "speciesIds" JSONB NOT NULL DEFAULT '[]',
    "commonName" VARCHAR(200) NOT NULL,
    "scientificName" VARCHAR(200),
    "symptomTags" JSONB NOT NULL DEFAULT '[]',
    "severity" VARCHAR(40) NOT NULL,
    "spreadRisk" VARCHAR(40) NOT NULL,
    "ipmSteps" JSONB NOT NULL DEFAULT '[]',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "scope" JSONB NOT NULL DEFAULT '{}',
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedesId" UUID,
    "authorId" UUID NOT NULL,
    "approvedBy" UUID,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PestDiseaseProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferenceEntry" (
    "id" UUID NOT NULL,
    "kind" "ReferenceKind" NOT NULL,
    "code" VARCHAR(80),
    "name" VARCHAR(200) NOT NULL,
    "normalizedName" VARCHAR(200) NOT NULL,
    "parentCode" VARCHAR(20),
    "aliases" JSONB NOT NULL DEFAULT '[]',
    "isGeneric" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferenceEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnansweredQuestion" (
    "id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "normalizedQuestion" VARCHAR(400) NOT NULL,
    "context" JSONB NOT NULL DEFAULT '{}',
    "frequency" INTEGER NOT NULL DEFAULT 1,
    "status" "UnansweredStatus" NOT NULL DEFAULT 'OPEN',
    "assignedTo" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UnansweredQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "context" JSONB NOT NULL DEFAULT '{}',
    "status" "ConversationStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationMessage" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "role" "MessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "modality" "MessageModality" NOT NULL DEFAULT 'TEXT',
    "citations" JSONB NOT NULL DEFAULT '[]',
    "metadata" JSONB,
    "answerLogId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiAnswerLog" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "citations" JSONB NOT NULL DEFAULT '[]',
    "answerKind" "AnswerKind" NOT NULL,
    "modelVersion" VARCHAR(120) NOT NULL,
    "promptVersion" VARCHAR(80) NOT NULL,
    "kbVersion" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiAnswerLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerFeedback" (
    "id" UUID NOT NULL,
    "answerId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "rating" "FeedbackRating" NOT NULL,
    "reasonCode" VARCHAR(80),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnswerFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosisCase" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "subjectDomain" "DiagnosisDomain" NOT NULL DEFAULT 'CROP',
    "subjectRef" JSONB,
    "mediaIds" JSONB NOT NULL DEFAULT '[]',
    "status" "DiagnosisStatus" NOT NULL DEFAULT 'DRAFT',
    "quality" JSONB,
    "disclaimerVersion" VARCHAR(80),
    "modelVersion" VARCHAR(120),
    "kbVersion" VARCHAR(120),
    "policyVersion" VARCHAR(80),
    "errorCode" VARCHAR(80),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "DiagnosisCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosisCandidate" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "profileId" UUID,
    "knowledgeVersion" INTEGER,
    "label" VARCHAR(200) NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "severity" VARCHAR(40),
    "observedSymptoms" JSONB NOT NULL DEFAULT '[]',
    "adviceRefs" JSONB NOT NULL DEFAULT '[]',
    "chemicalAllowed" BOOLEAN NOT NULL DEFAULT false,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "DiagnosisCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosisFeedback" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "rating" "DiagnosisRating" NOT NULL,
    "actualResult" VARCHAR(200),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiagnosisFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaptureSession" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "context" JSONB NOT NULL DEFAULT '{}',
    "locale" VARCHAR(20) NOT NULL DEFAULT 'vi-VN',
    "timezone" VARCHAR(60) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "state" "CaptureState" NOT NULL DEFAULT 'COLLECTING',
    "draftVersion" INTEGER NOT NULL DEFAULT 0,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "providerVersions" JSONB,
    "discardReason" VARCHAR(120),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CaptureSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaptureTurn" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "clientTurnId" VARCHAR(120),
    "turnIndex" INTEGER NOT NULL,
    "role" "MessageRole" NOT NULL,
    "modality" "MessageModality" NOT NULL,
    "transcript" TEXT,
    "normalizedText" TEXT,
    "extractedSlots" JSONB,
    "assistantQuestion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaptureTurn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityDraft" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "operation" "CaptureOperation" NOT NULL DEFAULT 'CREATE',
    "entityType" "CaptureEntityType" NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "fieldProvenance" JSONB NOT NULL DEFAULT '[]',
    "missingRequired" JSONB NOT NULL DEFAULT '[]',
    "missingRecommended" JSONB NOT NULL DEFAULT '[]',
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "status" "DraftStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EntityDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaptureCommit" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "draftVersion" INTEGER NOT NULL,
    "idempotencyKey" VARCHAR(160) NOT NULL,
    "status" "CaptureCommitStatus" NOT NULL,
    "createdRefs" JSONB NOT NULL DEFAULT '[]',
    "rulePackVersion" VARCHAR(40),
    "validatorVersion" VARCHAR(40) NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "errorCode" VARCHAR(80),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "CaptureCommit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Farm" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "displayName" VARCHAR(160) NOT NULL,
    "provinceCode" VARCHAR(10),
    "communeCode" VARCHAR(10),
    "type" "FarmType" NOT NULL DEFAULT 'GARDEN',
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Farm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Site" (
    "id" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "type" "SiteType" NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "areaM2" DOUBLE PRECISION,
    "areaPrecision" VARCHAR(20) NOT NULL DEFAULT 'EXACT',
    "status" "SiteStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Site_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionUnit" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "domain" "ProductionDomain" NOT NULL DEFAULT 'CROP',
    "speciesId" VARCHAR(80),
    "speciesLabel" VARCHAR(160) NOT NULL,
    "catalogStatus" "CatalogStatus" NOT NULL DEFAULT 'VERIFIED',
    "variety" VARCHAR(160),
    "purpose" VARCHAR(80),
    "startDate" TIMESTAMP(3) NOT NULL,
    "plantingMethod" VARCHAR(80),
    "status" "ProductionStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventLog" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "unitId" UUID,
    "siteId" UUID,
    "eventType" "EventType" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "timePrecision" "TimePrecision" NOT NULL DEFAULT 'DAY',
    "source" "EventSource" NOT NULL DEFAULT 'VOICE_CAPTURE',
    "payload" JSONB NOT NULL DEFAULT '{}',
    "provenance" JSONB,
    "correctsEventId" UUID,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeatherSnapshot" (
    "id" UUID NOT NULL,
    "provinceCode" VARCHAR(10) NOT NULL,
    "communeCode" VARCHAR(10) NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "current" JSONB NOT NULL,
    "hourly" JSONB NOT NULL DEFAULT '[]',
    "daily" JSONB NOT NULL DEFAULT '[]',
    "source" VARCHAR(80) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeatherSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeatherAlert" (
    "id" UUID NOT NULL,
    "provinceCodes" JSONB NOT NULL DEFAULT '[]',
    "communeCodes" JSONB NOT NULL DEFAULT '[]',
    "type" "WeatherAlertType" NOT NULL DEFAULT 'OTHER',
    "severity" "WeatherSeverity" NOT NULL DEFAULT 'INFO',
    "title" VARCHAR(240) NOT NULL,
    "message" TEXT NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validTo" TIMESTAMP(3) NOT NULL,
    "source" VARCHAR(80) NOT NULL,
    "externalAlertId" VARCHAR(160),
    "status" "WeatherAlertStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeatherAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NewsArticle" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "summary" TEXT NOT NULL,
    "bodyBlocks" JSONB NOT NULL DEFAULT '[]',
    "coverMediaId" UUID,
    "category" VARCHAR(80) NOT NULL,
    "tags" JSONB NOT NULL DEFAULT '[]',
    "regionCodes" JSONB NOT NULL DEFAULT '[]',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "author" VARCHAR(160),
    "status" "NewsStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NewsArticle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "priority" "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
    "title" VARCHAR(240) NOT NULL,
    "body" TEXT NOT NULL,
    "payloadRefs" JSONB NOT NULL DEFAULT '{}',
    "sourceEventId" VARCHAR(200) NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "ownerHouseholdId" UUID NOT NULL,
    "purpose" "MediaPurpose" NOT NULL,
    "mime" VARCHAR(120) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "checksum" VARCHAR(64) NOT NULL,
    "storageKey" VARCHAR(300) NOT NULL,
    "originalName" VARCHAR(240),
    "status" "MediaStatus" NOT NULL DEFAULT 'PENDING_SCAN',
    "ttlAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_seq_key" ON "OutboxEvent"("seq");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_availableAt_idx" ON "OutboxEvent"("status", "availableAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_aggregateId_status_idx" ON "OutboxEvent"("aggregateId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Account_loginIdentifier_key" ON "Account"("loginIdentifier");

-- CreateIndex
CREATE UNIQUE INDEX "Household_ownerAccountId_key" ON "Household"("ownerAccountId");

-- CreateIndex
CREATE INDEX "Household_provinceCode_communeCode_idx" ON "Household"("provinceCode", "communeCode");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthSession_accountId_idx" ON "AuthSession"("accountId");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE INDEX "Consent_householdId_type_idx" ON "Consent"("householdId", "type");

-- CreateIndex
CREATE INDEX "KnowledgeItem_status_kind_idx" ON "KnowledgeItem"("status", "kind");

-- CreateIndex
CREATE INDEX "KnowledgeItem_supersedesId_idx" ON "KnowledgeItem"("supersedesId");

-- CreateIndex
CREATE INDEX "PestDiseaseProfile_status_commonName_idx" ON "PestDiseaseProfile"("status", "commonName");

-- CreateIndex
CREATE UNIQUE INDEX "ReferenceEntry_code_key" ON "ReferenceEntry"("code");

-- CreateIndex
CREATE INDEX "ReferenceEntry_kind_status_idx" ON "ReferenceEntry"("kind", "status");

-- CreateIndex
CREATE INDEX "ReferenceEntry_parentCode_idx" ON "ReferenceEntry"("parentCode");

-- CreateIndex
CREATE INDEX "UnansweredQuestion_normalizedQuestion_idx" ON "UnansweredQuestion"("normalizedQuestion");

-- CreateIndex
CREATE INDEX "UnansweredQuestion_status_idx" ON "UnansweredQuestion"("status");

-- CreateIndex
CREATE INDEX "Conversation_householdId_updatedAt_idx" ON "Conversation"("householdId", "updatedAt");

-- CreateIndex
CREATE INDEX "ConversationMessage_conversationId_createdAt_idx" ON "ConversationMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "AiAnswerLog_householdId_createdAt_idx" ON "AiAnswerLog"("householdId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerFeedback_answerId_householdId_key" ON "AnswerFeedback"("answerId", "householdId");

-- CreateIndex
CREATE INDEX "DiagnosisCase_householdId_createdAt_idx" ON "DiagnosisCase"("householdId", "createdAt");

-- CreateIndex
CREATE INDEX "DiagnosisCandidate_caseId_idx" ON "DiagnosisCandidate"("caseId");

-- CreateIndex
CREATE INDEX "DiagnosisFeedback_caseId_idx" ON "DiagnosisFeedback"("caseId");

-- CreateIndex
CREATE INDEX "CaptureSession_householdId_updatedAt_idx" ON "CaptureSession"("householdId", "updatedAt");

-- CreateIndex
CREATE INDEX "CaptureTurn_sessionId_turnIndex_idx" ON "CaptureTurn"("sessionId", "turnIndex");

-- CreateIndex
CREATE UNIQUE INDEX "CaptureTurn_sessionId_clientTurnId_key" ON "CaptureTurn"("sessionId", "clientTurnId");

-- CreateIndex
CREATE INDEX "EntityDraft_sessionId_idx" ON "EntityDraft"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "CaptureCommit_idempotencyKey_key" ON "CaptureCommit"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CaptureCommit_sessionId_idx" ON "CaptureCommit"("sessionId");

-- CreateIndex
CREATE INDEX "CaptureCommit_householdId_idx" ON "CaptureCommit"("householdId");

-- CreateIndex
CREATE INDEX "Farm_householdId_idx" ON "Farm"("householdId");

-- CreateIndex
CREATE INDEX "Site_farmId_idx" ON "Site"("farmId");

-- CreateIndex
CREATE INDEX "ProductionUnit_siteId_status_idx" ON "ProductionUnit"("siteId", "status");

-- CreateIndex
CREATE INDEX "EventLog_householdId_occurredAt_idx" ON "EventLog"("householdId", "occurredAt");

-- CreateIndex
CREATE INDEX "EventLog_unitId_idx" ON "EventLog"("unitId");

-- CreateIndex
CREATE INDEX "EventLog_siteId_idx" ON "EventLog"("siteId");

-- CreateIndex
CREATE INDEX "WeatherSnapshot_provinceCode_communeCode_validUntil_idx" ON "WeatherSnapshot"("provinceCode", "communeCode", "validUntil");

-- CreateIndex
CREATE INDEX "WeatherAlert_status_validTo_idx" ON "WeatherAlert"("status", "validTo");

-- CreateIndex
CREATE UNIQUE INDEX "WeatherAlert_source_externalAlertId_validFrom_key" ON "WeatherAlert"("source", "externalAlertId", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "NewsArticle_slug_key" ON "NewsArticle"("slug");

-- CreateIndex
CREATE INDEX "NewsArticle_status_publishedAt_idx" ON "NewsArticle"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "Notification_householdId_createdAt_idx" ON "Notification"("householdId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_householdId_sourceEventId_category_key" ON "Notification"("householdId", "sourceEventId", "category");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerHouseholdId_purpose_idx" ON "MediaAsset"("ownerHouseholdId", "purpose");

-- CreateIndex
CREATE INDEX "MediaAsset_status_ttlAt_idx" ON "MediaAsset"("status", "ttlAt");

-- AddForeignKey
ALTER TABLE "Household" ADD CONSTRAINT "Household_ownerAccountId_fkey" FOREIGN KEY ("ownerAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosisCandidate" ADD CONSTRAINT "DiagnosisCandidate_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "DiagnosisCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosisFeedback" ADD CONSTRAINT "DiagnosisFeedback_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "DiagnosisCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaptureTurn" ADD CONSTRAINT "CaptureTurn_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CaptureSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityDraft" ADD CONSTRAINT "EntityDraft_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CaptureSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaptureCommit" ADD CONSTRAINT "CaptureCommit_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CaptureSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Site" ADD CONSTRAINT "Site_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "Farm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
