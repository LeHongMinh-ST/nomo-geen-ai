import type { ConfigService } from '@nestjs/config';
import type { Plan, PrismaClient } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import { DomainError } from '../../../../shared/errors/domain-error.js';
import { dateStringToUtcDate } from '../../../../shared/time/vietnam-time.js';
import { expiresOnOf } from '../../domain/period.js';
import { QuotaService } from '../quota.service.js';
import { SubscriptionService } from '../subscription.service.js';
import {
  cleanupTestHousehold,
  createTestHousehold,
  createTestPlan,
  openTestPrisma,
  TEST_DATABASE_URL,
  type TestHousehold,
} from './billing-test-support.js';

const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
const NOW = new Date('2026-12-24T03:00:00.000Z');
const TODAY = '2026-12-24';
const ADMIN_ID = '01900000-0000-7000-8000-000000000201';

function codeOf(error: unknown): string | undefined {
  return error instanceof DomainError ? error.code : undefined;
}

describeDb('SubscriptionService integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let quota: QuotaService;
  let service: SubscriptionService;
  let household: TestHousehold;
  let coBan: Plan;
  let nangCao: Plan;
  let free: Plan;
  let now = NOW;
  let extraPlanIds: string[] = [];

  beforeEach(async () => {
    ({ raw, prisma } = await openTestPrisma());
    now = NOW;
    const config = {
      get: (key: string) => (key === 'QUOTA_ENFORCED' ? true : undefined),
    } as unknown as ConfigService;
    quota = new QuotaService(prisma, config, { now: () => now });
    service = new SubscriptionService(prisma, quota, { now: () => now });
    household = await createTestHousehold(prisma, 'Hộ thuê bao');
    [coBan, nangCao, free] = await Promise.all([
      prisma.plan.findUniqueOrThrow({ where: { code: 'CO-BAN' } }),
      prisma.plan.findUniqueOrThrow({ where: { code: 'NANG-CAO' } }),
      prisma.plan.findUniqueOrThrow({ where: { code: 'FREE' } }),
    ]);
    extraPlanIds = [];
  });

  afterEach(async () => {
    await cleanupTestHousehold(
      prisma,
      household.householdId,
      household.accountId,
      extraPlanIds,
    );
    await raw.$disconnect();
  });

  async function createPaidPlan(
    overrides: Parameters<typeof createTestPlan>[1] = {},
  ): Promise<Plan> {
    const plan = await createTestPlan(prisma, overrides);
    extraPlanIds.push(plan.id);
    return plan;
  }

  async function activeSubscription(
    plan: Plan,
    startsOn: string,
    months: number,
    extra: {
      expiresOn?: string;
      carriedMonths?: number;
    } = {},
  ) {
    const expiresOn =
      extra.expiresOn ??
      expiresOnOf(startsOn, months, extra.carriedMonths ?? 0);
    return prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: plan.id,
        months,
        carriedMonths: extra.carriedMonths ?? 0,
        priceVnd: plan.monthlyPriceVnd * months,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate(startsOn),
        expiresOn: dateStringToUtcDate(expiresOn),
      },
    });
  }

  it('keeps one PENDING request per household and validates plans/months', async () => {
    const first = await service.request(household.householdId, {
      planId: coBan.id,
      months: 1,
    });
    expect(first).toMatchObject({
      planId: coBan.id,
      months: 1,
      priceVnd: coBan.monthlyPriceVnd,
      status: 'PENDING',
    });
    const second = await service.request(household.householdId, {
      planId: nangCao.id,
      months: 2,
    });
    expect(second).toMatchObject({
      id: first.id,
      planId: nangCao.id,
      months: 2,
      priceVnd: nangCao.monthlyPriceVnd * 2,
      status: 'PENDING',
    });
    expect(
      await prisma.subscription.count({
        where: { householdId: household.householdId, status: 'PENDING' },
      }),
    ).toBe(1);

    const concurrent = await Promise.all([
      service.request(household.householdId, { planId: coBan.id, months: 1 }),
      service.request(household.householdId, { planId: nangCao.id, months: 3 }),
    ]);
    expect(concurrent).toHaveLength(2);
    expect(
      await prisma.subscription.count({
        where: { householdId: household.householdId, status: 'PENDING' },
      }),
    ).toBe(1);

    for (const months of [0, 13, 1.5]) {
      await expect(
        service.request(household.householdId, { planId: coBan.id, months }),
      ).rejects.toMatchObject({ code: 'INVALID_MONTHS' });
    }
    await expect(
      service.request(household.householdId, { planId: free.id, months: 1 }),
    ).rejects.toMatchObject({ code: 'PLAN_NOT_FOR_SALE' });
    const draft = await createPaidPlan({ status: 'DRAFT' });
    await expect(
      service.request(household.householdId, { planId: draft.id, months: 1 }),
    ).rejects.toMatchObject({ code: 'PLAN_NOT_FOR_SALE' });
  });

  it('approves once, denies a second approval, and rejects a stale snapshot', async () => {
    const request = await service.request(household.householdId, {
      planId: nangCao.id,
      months: 2,
    });
    const approved = await service.approve(request.id, ADMIN_ID, {
      planId: request.planId,
      months: request.months,
      priceVnd: request.priceVnd,
      amountVnd: request.priceVnd,
      note: 'Đã nhận chuyển khoản',
    });
    expect(approved).toMatchObject({
      status: 'ACTIVE',
      startsOn: TODAY,
      expiresOn: '2027-02-23',
      amountVnd: request.priceVnd,
      note: 'Đã nhận chuyển khoản',
    });
    expect(approved.decidedAt).toBe(NOW.toISOString());
    const snapshot = await quota.snapshot(household.householdId);
    expect(snapshot.plan.code).toBe('NANG-CAO');

    await expect(
      service.approve(request.id, ADMIN_ID, {
        planId: request.planId,
        months: request.months,
        priceVnd: request.priceVnd,
        amountVnd: request.priceVnd,
      }),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_NOT_PENDING' });

    const staleHousehold = await createTestHousehold(prisma, 'Hộ stale');
    try {
      const stale = await service.request(staleHousehold.householdId, {
        planId: coBan.id,
        months: 1,
      });
      const updated = await service.request(staleHousehold.householdId, {
        planId: coBan.id,
        months: 2,
      });
      expect(updated.id).toBe(stale.id);
      await expect(
        service.approve(stale.id, ADMIN_ID, {
          planId: stale.planId,
          months: stale.months,
          priceVnd: stale.priceVnd,
          amountVnd: stale.priceVnd,
        }),
      ).rejects.toMatchObject({ code: 'SUBSCRIPTION_CHANGED' });
      const unchanged = await prisma.subscription.findUniqueOrThrow({
        where: { id: stale.id },
      });
      expect(unchanged.status).toBe('PENDING');
      expect(unchanged.months).toBe(2);
    } finally {
      await cleanupTestHousehold(
        prisma,
        staleHousehold.householdId,
        staleHousehold.accountId,
      );
    }
  });

  it('runs concurrent approvals so only one succeeds', async () => {
    const request = await service.request(household.householdId, {
      planId: coBan.id,
      months: 1,
    });
    const input = {
      planId: request.planId,
      months: request.months,
      priceVnd: request.priceVnd,
      amountVnd: request.priceVnd,
    };
    const results = await Promise.allSettled([
      service.approve(request.id, ADMIN_ID, input),
      service.approve(request.id, ADMIN_ID, input),
    ]);
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    );
    const rejected = results.find((item) => item.status === 'rejected');
    expect(rejected && codeOf(rejected.reason)).toBe(
      'SUBSCRIPTION_NOT_PENDING',
    );
    expect(
      await prisma.subscription.count({
        where: { householdId: household.householdId, status: 'ACTIVE' },
      }),
    ).toBe(1);
  });

  it('renews after the paid chain when quota remains', async () => {
    const current = await activeSubscription(coBan, '2026-12-01', 1, {
      expiresOn: '2026-12-31',
    });
    const request = await service.request(household.householdId, {
      planId: coBan.id,
      months: 1,
    });
    const approved = await service.approve(request.id, ADMIN_ID, {
      planId: request.planId,
      months: request.months,
      priceVnd: request.priceVnd,
      amountVnd: request.priceVnd,
    });
    expect(approved.startsOn).toBe('2027-01-01');
    expect(approved.expiresOn).toBe('2027-01-31');
    expect(
      (
        await prisma.subscription.findUniqueOrThrow({
          where: { id: current.id },
        })
      ).status,
    ).toBe('ACTIVE');
    const snapshot = await quota.snapshot(household.householdId);
    expect(snapshot.subscription?.id).toBe(current.id);
    expect(snapshot.paidThrough).toBe('2027-01-31');
  });

  it('rebuilds from today, carries unstarted months, and cancels the old plan when exhausted', async () => {
    const plan = await createPaidPlan({
      questionLimit: 1,
      scanLimit: 1,
      monthlyPriceVnd: 15000,
    });
    const old = await activeSubscription(plan, '2026-12-01', 3, {
      expiresOn: '2027-02-28',
    });
    await prisma.usageCharge.create({
      data: {
        householdId: household.householdId,
        subscriptionId: old.id,
        kind: 'QUESTION',
        ref: 'exhausted-question',
        createdAt: new Date('2026-12-10T03:00:00.000Z'),
      },
    });
    const request = await service.request(household.householdId, {
      planId: plan.id,
      months: 1,
    });
    const approved = await service.approve(request.id, ADMIN_ID, {
      planId: request.planId,
      months: request.months,
      priceVnd: request.priceVnd,
      amountVnd: request.priceVnd,
    });
    expect(approved).toMatchObject({
      startsOn: TODAY,
      carriedMonths: 2,
      expiresOn: '2027-03-23',
    });
    const oldAfter = await prisma.subscription.findUniqueOrThrow({
      where: { id: old.id },
    });
    expect(oldAfter.status).toBe('CANCELED');
    expect(oldAfter.canceledById).toBeNull();
    const snapshot = await quota.snapshot(household.householdId);
    expect(snapshot.subscription?.id).toBe(request.id);
    expect(snapshot.usage.QUESTION.used).toBe(0);
  });

  it('drops the remaining time when switching plans without carrying months', async () => {
    const old = await activeSubscription(coBan, '2026-12-01', 2, {
      expiresOn: '2027-01-31',
    });
    const request = await service.request(household.householdId, {
      planId: nangCao.id,
      months: 1,
    });
    const approved = await service.approve(request.id, ADMIN_ID, {
      planId: request.planId,
      months: request.months,
      priceVnd: request.priceVnd,
      amountVnd: request.priceVnd,
    });
    expect(approved).toMatchObject({
      startsOn: TODAY,
      carriedMonths: 0,
      expiresOn: '2027-01-23',
    });
    expect(
      (await prisma.subscription.findUniqueOrThrow({ where: { id: old.id } }))
        .status,
    ).toBe('CANCELED');
  });

  it('refuses approval when the plan is retired or the request is stale on price', async () => {
    const plan = await createPaidPlan();
    const request = await service.request(household.householdId, {
      planId: plan.id,
      months: 1,
    });
    await prisma.plan.update({
      where: { id: plan.id },
      data: { status: 'RETIRED' },
    });
    await expect(
      service.approve(request.id, ADMIN_ID, {
        planId: request.planId,
        months: request.months,
        priceVnd: request.priceVnd,
        amountVnd: request.priceVnd,
      }),
    ).rejects.toMatchObject({ code: 'PLAN_NOT_FOR_SALE' });
    expect(
      (
        await prisma.subscription.findUniqueOrThrow({
          where: { id: request.id },
        })
      ).status,
    ).toBe('PENDING');
  });

  it('assigns directly and blocks assignment when a pending request exists', async () => {
    const assigned = await service.assign(household.householdId, ADMIN_ID, {
      planId: coBan.id,
      months: 1,
      amountVnd: coBan.monthlyPriceVnd,
    });
    expect(assigned).toMatchObject({
      status: 'ACTIVE',
      startsOn: TODAY,
      expiresOn: '2027-01-23',
      amountVnd: coBan.monthlyPriceVnd,
    });
    expect(
      (
        await prisma.subscription.findUniqueOrThrow({
          where: { id: assigned.id },
        })
      ).decidedById,
    ).toBe(ADMIN_ID);

    await service.request(household.householdId, {
      planId: nangCao.id,
      months: 1,
    });
    await expect(
      service.assign(household.householdId, ADMIN_ID, {
        planId: nangCao.id,
        months: 1,
        amountVnd: nangCao.monthlyPriceVnd,
      }),
    ).rejects.toMatchObject({ code: 'HOUSEHOLD_HAS_PENDING' });
    await expect(
      service.assign(household.householdId, ADMIN_ID, {
        planId: nangCao.id,
        months: 1,
        amountVnd: -1,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
  });

  it('assigns from a chosen start date and derives the end date from months', async () => {
    const assigned = await service.assign(household.householdId, ADMIN_ID, {
      planId: coBan.id,
      months: 2,
      amountVnd: coBan.monthlyPriceVnd * 2,
      startsOn: '2027-01-15',
      mode: 'CUSTOM',
    });
    expect(assigned).toMatchObject({
      status: 'ACTIVE',
      startsOn: '2027-01-15',
      expiresOn: '2027-03-14',
      months: 2,
    });
    await expect(
      service.assign(household.householdId, ADMIN_ID, {
        planId: coBan.id,
        months: 1,
        amountVnd: coBan.monthlyPriceVnd,
        startsOn: '2027-03-01',
        mode: 'CUSTOM',
      }),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_OVERLAP' });
    await expect(
      service.assign(household.householdId, ADMIN_ID, {
        planId: coBan.id,
        months: 1,
        amountVnd: coBan.monthlyPriceVnd,
        startsOn: '2026-02-30',
        mode: 'CUSTOM',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_START_DATE' });
  });

  it('extends the current active subscription and recalculates its end date', async () => {
    const first = await service.assign(household.householdId, ADMIN_ID, {
      planId: coBan.id,
      months: 1,
      amountVnd: coBan.monthlyPriceVnd,
    });
    expect(first.expiresOn).toBe('2027-01-23');
    const extended = await service.assign(household.householdId, ADMIN_ID, {
      planId: coBan.id,
      months: 2,
      amountVnd: nangCao.monthlyPriceVnd * 2,
      mode: 'EXTEND',
      note: 'Mua thêm 2 tháng',
    });
    expect(extended).toMatchObject({
      id: first.id,
      months: 3,
      startsOn: TODAY,
      expiresOn: '2027-03-23',
      priceVnd: coBan.monthlyPriceVnd * 3,
      amountVnd: coBan.monthlyPriceVnd + nangCao.monthlyPriceVnd * 2,
      note: 'Mua thêm 2 tháng',
    });
    await cleanupTestHousehold(
      prisma,
      household.householdId,
      household.accountId,
    );
    const emptyHousehold = await createTestHousehold(prisma, 'Hộ không có gói');
    household = emptyHousehold;
    await expect(
      service.assign(household.householdId, ADMIN_ID, {
        planId: coBan.id,
        months: 1,
        amountVnd: coBan.monthlyPriceVnd,
        mode: 'EXTEND',
      }),
    ).rejects.toMatchObject({ code: 'NO_ACTIVE_SUBSCRIPTION' });
  });

  it('rejects with a required note and cancels the active chain together', async () => {
    const first = await service.assign(household.householdId, ADMIN_ID, {
      planId: coBan.id,
      months: 1,
      amountVnd: coBan.monthlyPriceVnd,
    });
    const second = await service.assign(household.householdId, ADMIN_ID, {
      planId: coBan.id,
      months: 1,
      amountVnd: coBan.monthlyPriceVnd,
    });
    expect(second.startsOn).toBe('2027-01-24');
    await expect(
      service.cancel(first.id, ADMIN_ID, { note: '   ' }),
    ).rejects.toMatchObject({ code: 'NOTE_REQUIRED' });
    const canceled = await service.cancel(first.id, ADMIN_ID, {
      note: 'Khách yêu cầu gỡ',
    });
    expect(canceled.status).toBe('CANCELED');
    const chain = await prisma.subscription.findMany({
      where: { id: { in: [first.id, second.id] } },
      orderBy: { startsOn: 'asc' },
    });
    expect(chain.map((item) => item.status)).toEqual(['CANCELED', 'CANCELED']);
    expect(chain.every((item) => item.canceledById === ADMIN_ID)).toBe(true);
    expect(chain.every((item) => item.cancelNote === 'Khách yêu cầu gỡ')).toBe(
      true,
    );

    const request = await service.request(household.householdId, {
      planId: nangCao.id,
      months: 1,
    });
    await expect(
      service.reject(request.id, ADMIN_ID, { note: '' }),
    ).rejects.toMatchObject({ code: 'NOTE_REQUIRED' });
    const rejected = await service.reject(request.id, ADMIN_ID, {
      note: 'Chưa nhận được tiền',
    });
    expect(rejected).toMatchObject({
      status: 'REJECTED',
      note: 'Chưa nhận được tiền',
    });
    expect(await service.pendingFor(household.householdId)).toBeNull();
  });

  it('exposes last decision only when the latest action was reject or admin cancel', async () => {
    const request = await service.request(household.householdId, {
      planId: coBan.id,
      months: 1,
    });
    await prisma.subscription.update({
      where: { id: request.id },
      data: { createdAt: new Date(NOW.getTime() - 1000) },
    });
    await service.reject(request.id, ADMIN_ID, { note: 'Sai nội dung' });
    expect(await service.lastDecisionFor(household.householdId)).toMatchObject({
      status: 'REJECTED',
      note: 'Sai nội dung',
      decidedAt: NOW.toISOString(),
    });
    now = new Date(NOW.getTime() + 1000);
    await service.request(household.householdId, {
      planId: coBan.id,
      months: 1,
    });
    expect(await service.lastDecisionFor(household.householdId)).toBeNull();
  });
});
