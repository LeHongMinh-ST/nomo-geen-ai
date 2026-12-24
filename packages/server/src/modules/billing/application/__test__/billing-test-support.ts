import { randomBytes } from 'node:crypto';
import { type Plan, PrismaClient } from '@prisma/client';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';

export const TEST_DATABASE_URL = integrationDatabaseUrl();

export interface TestHousehold {
  accountId: string;
  householdId: string;
  loginIdentifier: string;
  displayName: string;
}

export async function openTestPrisma(): Promise<{
  raw: PrismaClient;
  prisma: PrismaService;
}> {
  if (!TEST_DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL is required for this test');
  }
  const raw = new PrismaClient({
    datasources: { db: { url: TEST_DATABASE_URL } },
  });
  await raw.$connect();
  return { raw, prisma: raw as unknown as PrismaService };
}

export async function createTestHousehold(
  prisma: PrismaService,
  label = 'Hộ kiểm thử',
): Promise<TestHousehold> {
  const suffix = randomBytes(8).toString('hex');
  const loginIdentifier = `billing-${suffix}@nomogreen.test`;
  const account = await prisma.account.create({
    data: {
      loginIdentifier,
      passwordHash: 'not-a-real-hash',
      role: 'USER',
      status: 'ACTIVE',
    },
    select: { id: true },
  });
  const household = await prisma.household.create({
    data: {
      ownerAccountId: account.id,
      displayName: `${label} ${suffix.slice(0, 4)}`,
      provinceCode: '01',
      communeCode: '00004',
    },
    select: { id: true, displayName: true },
  });
  return {
    accountId: account.id,
    householdId: household.id,
    loginIdentifier,
    displayName: household.displayName,
  };
}

export async function createTestPlan(
  prisma: PrismaService,
  overrides: Partial<
    Pick<
      Plan,
      | 'code'
      | 'name'
      | 'monthlyPriceVnd'
      | 'questionLimit'
      | 'scanLimit'
      | 'status'
    >
  > = {},
): Promise<Plan> {
  const code =
    overrides.code ?? `TEST-${randomBytes(4).toString('hex').toUpperCase()}`;
  return prisma.plan.create({
    data: {
      code,
      name: overrides.name ?? `Gói ${code}`,
      description: 'Gói dùng cho kiểm thử.',
      monthlyPriceVnd: overrides.monthlyPriceVnd ?? 10000,
      questionLimit:
        overrides.questionLimit === undefined ? 5 : overrides.questionLimit,
      scanLimit: overrides.scanLimit === undefined ? 5 : overrides.scanLimit,
      status: overrides.status ?? 'ACTIVE',
    },
  });
}

export async function cleanupTestHousehold(
  prisma: PrismaService,
  householdId: string,
  accountId: string,
  planIds: string[] = [],
): Promise<void> {
  await prisma.usageCharge.deleteMany({ where: { householdId } });
  await prisma.subscription.deleteMany({ where: { householdId } });
  await prisma.household.deleteMany({ where: { id: householdId } });
  await prisma.account.deleteMany({ where: { id: accountId } });
  if (planIds.length > 0) {
    await prisma.plan.deleteMany({ where: { id: { in: planIds } } });
  }
}
