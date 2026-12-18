-- Additive migration: Knowledge catalog (Product/ProductTargetUse/StandardsCriteria)
-- and SafetyDecision (SafetyWindow/SafetyCheck) + input-application EventType values.

-- Extend EventType for recorded fertilizer/pesticide applications.
ALTER TYPE "EventType" ADD VALUE IF NOT EXISTS 'FERTILIZING';
ALTER TYPE "EventType" ADD VALUE IF NOT EXISTS 'PESTICIDE_APPLICATION';

-- CreateEnum
CREATE TYPE "OutputType" AS ENUM ('PRODUCE', 'MEAT', 'EGG', 'MILK', 'AQUA');

-- CreateEnum
CREATE TYPE "SafetyWindowStatus" AS ENUM ('ACTIVE', 'SUPERSEDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SafetyCheckType" AS ENUM ('PRE_ACTION', 'PRE_HARVEST', 'STANDARDS');

-- CreateEnum
CREATE TYPE "SafetyVerdict" AS ENUM ('A', 'B', 'C');

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL,
    "productKey" VARCHAR(120) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(240) NOT NULL,
    "activeIngredient" VARCHAR(300) NOT NULL,
    "productGroup" VARCHAR(120),
    "manufacturer" VARCHAR(240),
    "importer" VARCHAR(240),
    "sources" JSONB NOT NULL DEFAULT '[]',
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedBy" UUID,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductTargetUse" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "speciesId" VARCHAR(80),
    "targetLabel" VARCHAR(200) NOT NULL,
    "targetPest" VARCHAR(240),
    "outputType" "OutputType" NOT NULL,
    "dosageGuidance" TEXT,
    "withholdDays" INTEGER,
    "contraindicated" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductTargetUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StandardsCriteria" (
    "id" UUID NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "title" VARCHAR(240) NOT NULL,
    "description" TEXT NOT NULL,
    "requires" JSONB NOT NULL DEFAULT '[]',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedBy" UUID,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardsCriteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafetyWindow" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "unitId" UUID NOT NULL,
    "sourceEventId" UUID NOT NULL,
    "outputType" "OutputType" NOT NULL,
    "productKey" VARCHAR(120) NOT NULL,
    "productVersion" INTEGER NOT NULL,
    "withholdDays" INTEGER NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL,
    "safeFrom" TIMESTAMP(3) NOT NULL,
    "status" "SafetyWindowStatus" NOT NULL DEFAULT 'ACTIVE',
    "policyVersion" VARCHAR(80) NOT NULL,
    "supersedesId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SafetyWindow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafetyCheck" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "unitId" UUID,
    "siteId" UUID,
    "checkType" "SafetyCheckType" NOT NULL,
    "actionType" VARCHAR(80),
    "verdict" "SafetyVerdict" NOT NULL,
    "dataCompleteness" INTEGER NOT NULL,
    "reasonCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "details" JSONB NOT NULL DEFAULT '{}',
    "inputSnapshot" JSONB NOT NULL DEFAULT '{}',
    "evidenceRefs" JSONB NOT NULL DEFAULT '[]',
    "rulePackVersion" VARCHAR(80) NOT NULL,
    "policyVersion" VARCHAR(80) NOT NULL,
    "productKey" VARCHAR(120),
    "productVersion" INTEGER,
    "criteriaKey" VARCHAR(120),
    "criteriaVersion" INTEGER,
    "sourceEventId" UUID,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SafetyCheck_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SafetyCheck_dataCompleteness_range" CHECK ("dataCompleteness" >= 0 AND "dataCompleteness" <= 100),
    CONSTRAINT "SafetyCheck_c_requires_reasonCodes" CHECK ("verdict" <> 'C' OR array_length("reasonCodes", 1) IS NOT NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "Product_productKey_version_key" ON "Product"("productKey", "version");

-- CreateIndex
CREATE INDEX "Product_status_productKey_idx" ON "Product"("status", "productKey");

-- CreateIndex
CREATE INDEX "ProductTargetUse_productId_outputType_idx" ON "ProductTargetUse"("productId", "outputType");

-- CreateIndex
CREATE INDEX "ProductTargetUse_speciesId_outputType_idx" ON "ProductTargetUse"("speciesId", "outputType");

-- CreateIndex
CREATE UNIQUE INDEX "StandardsCriteria_key_version_key" ON "StandardsCriteria"("key", "version");

-- CreateIndex
CREATE INDEX "StandardsCriteria_status_key_idx" ON "StandardsCriteria"("status", "key");

-- CreateIndex
CREATE INDEX "SafetyWindow_householdId_unitId_outputType_status_idx" ON "SafetyWindow"("householdId", "unitId", "outputType", "status");

-- CreateIndex
CREATE INDEX "SafetyWindow_householdId_safeFrom_idx" ON "SafetyWindow"("householdId", "safeFrom");

-- CreateIndex
CREATE INDEX "SafetyWindow_sourceEventId_idx" ON "SafetyWindow"("sourceEventId");

-- CreateIndex
CREATE INDEX "SafetyCheck_householdId_createdAt_idx" ON "SafetyCheck"("householdId", "createdAt");

-- CreateIndex
CREATE INDEX "SafetyCheck_householdId_unitId_checkType_idx" ON "SafetyCheck"("householdId", "unitId", "checkType");

-- CreateIndex
CREATE INDEX "SafetyCheck_sourceEventId_idx" ON "SafetyCheck"("sourceEventId");

-- AddForeignKey
ALTER TABLE "ProductTargetUse" ADD CONSTRAINT "ProductTargetUse_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SafetyCheck is append-only/immutable after creation.
CREATE OR REPLACE FUNCTION "safety_check_immutable"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'SafetyCheck is append-only and immutable' USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "SafetyCheck_append_only"
BEFORE UPDATE OR DELETE ON "SafetyCheck"
FOR EACH ROW EXECUTE FUNCTION "safety_check_immutable"();
