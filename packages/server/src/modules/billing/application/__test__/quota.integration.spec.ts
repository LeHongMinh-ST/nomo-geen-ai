import type { ConfigService } from '@nestjs/config';
import type { PrismaClient } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  toVietnamDateString,
} from '../../../../shared/time/vietnam-time.js';
import { QuotaService } from '../quota.service.js';
import {
  cleanupTestHousehold,
  createTestHousehold,
  createTestPlan,
  openTestPrisma,
  TEST_DATABASE_URL,
  type TestHousehold,
} from './billing-test-support.js';

const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

describeDb('QuotaService integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let quota: QuotaService;
  let household: TestHousehold;
  let enforced = true;
  let now = new Date();
  let planIds: string[] = [];

  beforeEach(async () => {
    ({ raw, prisma } = await openTestPrisma());
    enforced = true;
    now = new Date();
    const config = {
      get: (key: string) => (key === 'QUOTA_ENFORCED' ? enforced : undefined),
    } as unknown as ConfigService;
    quota = new QuotaService(prisma, config, { now: () => now });
    household = await createTestHousehold(prisma, 'Hộ quota');
    planIds = [];
  });

  afterEach(async () => {
    await cleanupTestHousehold(
      prisma,
      household.householdId,
      household.accountId,
      planIds,
    );
    await raw.$disconnect();
  });

  async function activatePlan(
    questionLimit: number | null,
    scanLimit: number | null,
  ) {
    const plan = await createTestPlan(prisma, { questionLimit, scanLimit });
    planIds.push(plan.id);
    const today = toVietnamDateString(now);
    await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: plan.id,
        months: 1,
        priceVnd: 10000,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate(today),
        expiresOn: dateStringToUtcDate(addDaysToDateString(today, 20)),
      },
    });
    return plan;
  }

  it('allows exactly one of 20 concurrent consumes when one question remains', async () => {
    await activatePlan(1, 1);
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        quota.consume({
          householdId: household.householdId,
          kind: 'QUESTION',
          ref: `race-${index}`,
        }),
      ),
    );
    expect(results.filter((result) => result.allowed)).toHaveLength(1);
    expect(
      results.filter((result) => result.allowed && result.charged),
    ).toHaveLength(1);
    expect(
      await prisma.usageCharge.count({
        where: { householdId: household.householdId, kind: 'QUESTION' },
      }),
    ).toBe(1);
  });

  it('does not charge twice for the same ref and refund is idempotent', async () => {
    await activatePlan(5, 5);
    const input = {
      householdId: household.householdId,
      kind: 'QUESTION' as const,
      ref: 'same-ref',
    };
    await expect(quota.consume(input)).resolves.toEqual({
      allowed: true,
      charged: true,
    });
    await expect(quota.consume(input)).resolves.toEqual({
      allowed: true,
      charged: false,
    });
    expect(
      await prisma.usageCharge.count({
        where: { householdId: household.householdId, kind: 'QUESTION' },
      }),
    ).toBe(1);

    await quota.refund('QUESTION', 'same-ref');
    await quota.refund('QUESTION', 'same-ref');
    expect(
      await prisma.usageCharge.count({
        where: { householdId: household.householdId, kind: 'QUESTION' },
      }),
    ).toBe(0);
    await expect(quota.consume(input)).resolves.toEqual({
      allowed: true,
      charged: true,
    });
  });

  it('settles only a charged unanswered turn', async () => {
    await activatePlan(5, 5);
    const charged = { ref: 'settle-1', charged: true, answered: false };
    await quota.settle(charged);
    expect(await prisma.usageCharge.count({ where: { ref: 'settle-1' } })).toBe(
      0,
    );

    await quota.consume({
      householdId: household.householdId,
      kind: 'SCAN',
      ref: 'settle-2',
    });
    await quota.settle({ ref: 'settle-2', charged: true, answered: true });
    expect(await prisma.usageCharge.count({ where: { ref: 'settle-2' } })).toBe(
      1,
    );
    await quota.settle({
      ref: 'never-charged',
      charged: false,
      answered: false,
    });
  });

  it('blocks usage and reports no plan after expiry', async () => {
    const plan = await createTestPlan(prisma, {
      questionLimit: 10,
      scanLimit: 10,
    });
    planIds.push(plan.id);
    const today = toVietnamDateString(now);
    await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: plan.id,
        months: 1,
        priceVnd: 10000,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate(addDaysToDateString(today, -40)),
        expiresOn: dateStringToUtcDate(addDaysToDateString(today, -11)),
      },
    });
    await prisma.usageCharge.create({
      data: {
        householdId: household.householdId,
        kind: 'QUESTION',
        ref: 'free-before-paid',
        subscriptionId: null,
      },
    });

    const consumed = await quota.consume({
      householdId: household.householdId,
      kind: 'QUESTION',
      ref: 'after-expiry',
    });
    expect(consumed).toMatchObject({ allowed: false, planCode: null });
    const snapshot = await quota.snapshot(household.householdId);
    expect(snapshot.plan).toBeNull();
    expect(snapshot.subscription).toBeNull();
    expect(snapshot.usage.QUESTION).toMatchObject({
      used: 1,
      limit: 0,
      resetsOn: null,
    });
  });

  it('enforces limit 0 and records usage for an unlimited plan', async () => {
    const today = toVietnamDateString(now);
    const disabled = await createTestPlan(prisma, {
      questionLimit: 0,
      scanLimit: 0,
    });
    const unlimited = await createTestPlan(prisma, {
      questionLimit: null,
      scanLimit: null,
    });
    planIds.push(disabled.id, unlimited.id);
    const disabledSub = await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: disabled.id,
        months: 1,
        priceVnd: 0,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate(today),
        expiresOn: dateStringToUtcDate(addDaysToDateString(today, 20)),
      },
    });
    const blocked = await quota.consume({
      householdId: household.householdId,
      kind: 'QUESTION',
      ref: 'disabled-1',
    });
    expect(blocked).toMatchObject({ allowed: false });
    expect(
      await prisma.usageCharge.count({ where: { ref: 'disabled-1' } }),
    ).toBe(0);

    await prisma.subscription.update({
      where: { id: disabledSub.id },
      data: { status: 'CANCELED', canceledAt: now },
    });
    await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: unlimited.id,
        months: 1,
        priceVnd: 0,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate(today),
        expiresOn: dateStringToUtcDate(addDaysToDateString(today, 20)),
      },
    });
    await expect(
      quota.consume({
        householdId: household.householdId,
        kind: 'QUESTION',
        ref: 'unlimited-1',
      }),
    ).resolves.toEqual({ allowed: true, charged: true });
    const snapshot = await quota.snapshot(household.householdId);
    expect(snapshot.usage.QUESTION).toMatchObject({
      used: 1,
      limit: null,
    });
  });

  it('applies a limit change on the next call', async () => {
    const today = toVietnamDateString(now);
    const plan = await createTestPlan(prisma, {
      questionLimit: 1,
      scanLimit: 1,
    });
    planIds.push(plan.id);
    await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: plan.id,
        months: 1,
        priceVnd: 10000,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate(today),
        expiresOn: dateStringToUtcDate(addDaysToDateString(today, 20)),
      },
    });
    await expect(
      quota.consume({
        householdId: household.householdId,
        kind: 'QUESTION',
        ref: 'limit-1',
      }),
    ).resolves.toEqual({ allowed: true, charged: true });
    await expect(
      quota.consume({
        householdId: household.householdId,
        kind: 'QUESTION',
        ref: 'limit-2',
      }),
    ).resolves.toMatchObject({ allowed: false });

    await prisma.plan.update({
      where: { id: plan.id },
      data: { questionLimit: 2 },
    });
    await expect(
      quota.consume({
        householdId: household.householdId,
        kind: 'QUESTION',
        ref: 'limit-2',
      }),
    ).resolves.toEqual({ allowed: true, charged: true });
  });

  it('skips charging entirely when QUOTA_ENFORCED is false', async () => {
    await activatePlan(5, 5);
    enforced = false;
    await expect(
      quota.consume({
        householdId: household.householdId,
        kind: 'QUESTION',
        ref: 'off-1',
      }),
    ).resolves.toEqual({ allowed: true, charged: false });
    expect(
      await prisma.usageCharge.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);
    enforced = true;
    await expect(
      quota.consume({
        householdId: household.householdId,
        kind: 'QUESTION',
        ref: 'off-1',
      }),
    ).resolves.toEqual({ allowed: true, charged: true });
  });

  it('returns resetsOn from the next period or chained subscription and paidThrough', async () => {
    const plan = await createTestPlan(prisma, {
      questionLimit: 5,
      scanLimit: 5,
    });
    planIds.push(plan.id);
    await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: plan.id,
        months: 3,
        priceVnd: 30000,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate('2026-12-01'),
        expiresOn: dateStringToUtcDate('2027-02-28'),
      },
    });
    now = new Date('2026-12-23T20:00:00.000Z');
    const first = await quota.snapshot(household.householdId);
    expect(first.subscription).toMatchObject({
      startsOn: '2026-12-01',
      expiresOn: '2027-02-28',
    });
    expect(first.usage.QUESTION.resetsOn).toBe('2027-01-01');
    expect(first.paidThrough).toBe('2027-02-28');

    await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: plan.id,
        months: 1,
        priceVnd: 10000,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate('2027-03-01'),
        expiresOn: dateStringToUtcDate('2027-03-31'),
      },
    });
    now = new Date('2027-02-14T20:00:00.000Z');
    const last = await quota.snapshot(household.householdId);
    expect(last.usage.QUESTION.resetsOn).toBe('2027-03-01');
    expect(last.paidThrough).toBe('2027-03-31');
  });
});
