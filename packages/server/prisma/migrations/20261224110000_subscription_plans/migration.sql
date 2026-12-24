-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'ACTIVE', 'RETIRED');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED', 'CANCELED');

-- CreateEnum
CREATE TYPE "UsageKind" AS ENUM ('QUESTION', 'SCAN');

-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('ADMIN', 'EDITOR');

-- CreateTable
CREATE TABLE "Plan" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" TEXT,
    "monthlyPriceVnd" INTEGER NOT NULL,
    "questionLimit" INTEGER,
    "scanLimit" INTEGER,
    "status" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "months" INTEGER NOT NULL,
    "carriedMonths" INTEGER NOT NULL DEFAULT 0,
    "priceVnd" INTEGER NOT NULL,
    "amountVnd" INTEGER,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING',
    "startsOn" DATE,
    "expiresOn" DATE,
    "note" TEXT,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "cancelNote" TEXT,
    "canceledById" UUID,
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageCharge" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "subscriptionId" UUID,
    "kind" "UsageKind" NOT NULL,
    "ref" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" UUID NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "displayName" VARCHAR(160) NOT NULL,
    "role" "AdminRole" NOT NULL DEFAULT 'EDITOR',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminSession" (
    "id" UUID NOT NULL,
    "adminUserId" UUID NOT NULL,
    "tokenHash" VARCHAR(128) NOT NULL,
    "previousTokenHash" VARCHAR(128),
    "rotatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plan_code_key" ON "Plan"("code");

-- CreateIndex
CREATE INDEX "Subscription_status_expiresOn_idx" ON "Subscription"("status", "expiresOn");

-- CreateIndex
CREATE INDEX "Subscription_householdId_status_idx" ON "Subscription"("householdId", "status");

-- Partial unique index: at most one PENDING request per household.
CREATE UNIQUE INDEX "Subscription_one_pending_per_household_idx"
    ON "Subscription"("householdId")
    WHERE "status" = 'PENDING';

-- CreateIndex
CREATE UNIQUE INDEX "UsageCharge_kind_ref_key" ON "UsageCharge"("kind", "ref");

-- CreateIndex
CREATE INDEX "UsageCharge_householdId_kind_subscriptionId_createdAt_idx"
    ON "UsageCharge"("householdId", "kind", "subscriptionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_email_key" ON "AdminUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AdminSession_tokenHash_key" ON "AdminSession"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "AdminSession_previousTokenHash_key" ON "AdminSession"("previousTokenHash");

-- CreateIndex
CREATE INDEX "AdminSession_adminUserId_idx" ON "AdminSession"("adminUserId");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_householdId_fkey"
    FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_fkey"
    FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageCharge" ADD CONSTRAINT "UsageCharge_householdId_fkey"
    FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UsageCharge" ADD CONSTRAINT "UsageCharge_subscriptionId_fkey"
    FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminSession" ADD CONSTRAINT "AdminSession_adminUserId_fkey"
    FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma cannot express CHECK constraints; those carry the plan invariants.
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_amounts_non_negative"
    CHECK (
        "monthlyPriceVnd" >= 0
        AND ("questionLimit" IS NULL OR "questionLimit" >= 0)
        AND ("scanLimit" IS NULL OR "scanLimit" >= 0)
    );

ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_amounts_valid"
    CHECK (
        "months" BETWEEN 1 AND 12
        AND "carriedMonths" >= 0
        AND "priceVnd" >= 0
        AND ("amountVnd" IS NULL OR "amountVnd" >= 0)
    );

ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_active_dates_required"
    CHECK (
        "status" <> 'ACTIVE'
        OR ("startsOn" IS NOT NULL AND "expiresOn" IS NOT NULL)
    );

-- Default plans are data so production has them right after migrate.
INSERT INTO "Plan" ("id", "code", "name", "description", "monthlyPriceVnd", "questionLimit", "scanLimit", "status", "createdAt", "updatedAt")
VALUES
    (
        '01900000-0000-7000-8000-000000000901',
        'FREE',
        'Miễn phí',
        'Gói mặc định khi chưa có thuê bao trả phí, dùng một lượt hỏi và một lượt quét.',
        0,
        1,
        1,
        'ACTIVE',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    ),
    (
        '01900000-0000-7000-8000-000000000902',
        'CO-BAN',
        'Cơ bản',
        'Gói phổ thông cho nông hộ hỏi và quét ảnh hằng tháng.',
        29000,
        70,
        50,
        'ACTIVE',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    ),
    (
        '01900000-0000-7000-8000-000000000903',
        'NANG-CAO',
        'Nâng cao',
        'Gói cho nông hộ dùng nhiều, hạn mức hỏi và quét cao hơn.',
        49000,
        130,
        80,
        'ACTIVE',
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code") DO NOTHING;

-- Copy legacy staff accounts into AdminUser, keeping ids and roles. They stay
-- locked until a new password is set with `pnpm admin:create`.
INSERT INTO "AdminUser" ("id", "email", "passwordHash", "displayName", "role", "isActive", "createdAt", "updatedAt")
SELECT
    a."id",
    a."loginIdentifier",
    a."passwordHash",
    COALESCE(h."displayName", a."loginIdentifier"),
    CASE
        WHEN a."role" = 'ADMIN' THEN 'ADMIN'::"AdminRole"
        ELSE 'EDITOR'::"AdminRole"
    END,
    false,
    a."createdAt",
    a."updatedAt"
FROM "Account" a
LEFT JOIN "Household" h ON h."ownerAccountId" = a."id"
WHERE a."role" IN ('EDITOR', 'ADMIN')
  AND a."loginIdentifier" LIKE '%@%'
ON CONFLICT ("email") DO NOTHING;
