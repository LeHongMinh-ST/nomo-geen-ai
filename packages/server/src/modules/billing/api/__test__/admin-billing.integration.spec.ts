import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AdminAuthGuard } from '../../../../shared/auth/admin-auth.guard.js';
import { CLOCK } from '../../../../shared/clock/clock.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
} from '../../../../shared/time/vietnam-time.js';
import { AdminAuthController } from '../../../admin-access/api/admin-auth.controller.js';
import { AdminAuthService } from '../../../admin-access/application/admin-auth.service.js';
import { LoginRateLimitService } from '../../../admin-access/application/login-rate-limit.service.js';
import {
  cleanupTestHousehold,
  createTestHousehold,
  openTestPrisma,
  TEST_DATABASE_URL,
  type TestHousehold,
} from '../../application/__test__/billing-test-support.js';
import { AdminBillingQueryService } from '../../application/admin-household.query.js';
import { PlanService } from '../../application/plan.service.js';
import { QuotaService } from '../../application/quota.service.js';
import { SubscriptionService } from '../../application/subscription.service.js';
import { transferContentOf } from '../../domain/transfer-content.js';
import { AdminBillingController } from '../admin-billing.controller.js';

const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
const NOW = new Date('2026-12-24T03:00:00.000Z');
const TODAY = '2026-12-24';
const SECRET = 'admin-billing-test-secret';
const PASSWORD = 'StrongPassword123';

interface LoginResponse {
  accessToken: string;
}

function jsonOf<T>(response: { json(): unknown }): T {
  return response.json() as T;
}

describeDb('AdminBillingController HTTP integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let app: NestFastifyApplication;
  let jwt: JwtService;
  let quota: QuotaService;
  let subscriptions: SubscriptionService;
  let plans: PlanService;
  let household: TestHousehold;
  let adminToken: string;
  let editorToken: string;
  let adminUserId: string;
  let editorUserId: string;
  let codePrefix: string;
  let householdIds: string[] = [];

  beforeEach(async () => {
    ({ raw, prisma } = await openTestPrisma());
    codePrefix = `IT${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
    jwt = new JwtService({ secret: SECRET, signOptions: { expiresIn: 900 } });
    const config = {
      get: (key: string) => {
        if (key === 'QUOTA_ENFORCED') return true;
        if (key === 'JWT_ACCESS_SECRET') return SECRET;
        if (key === 'JWT_ACCESS_TTL_SECONDS') return 900;
        if (key === 'COOKIE_SECURE') return false;
        return undefined;
      },
    } as unknown as ConfigService;
    const clock = { now: () => NOW };
    quota = new QuotaService(prisma, config, clock);
    subscriptions = new SubscriptionService(prisma, quota, clock);
    plans = new PlanService(prisma, clock);
    const queries = new AdminBillingQueryService(
      prisma,
      quota,
      subscriptions,
      clock,
    );
    const moduleRef = await Test.createTestingModule({
      controllers: [AdminAuthController, AdminBillingController],
      providers: [
        AdminAuthService,
        LoginRateLimitService,
        AdminAuthGuard,
        Reflector,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: config },
        { provide: CLOCK, useValue: clock },
        { provide: PlanService, useValue: plans },
        { provide: QuotaService, useValue: quota },
        { provide: SubscriptionService, useValue: subscriptions },
        { provide: AdminBillingQueryService, useValue: queries },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    household = await createTestHousehold(prisma, 'Hộ admin billing');
    householdIds = [household.householdId];
    adminUserId = await createAdmin('ADMIN', 'admin');
    editorUserId = await createAdmin('EDITOR', 'editor');
    adminToken = (await login('admin')).accessToken;
    editorToken = (await login('editor')).accessToken;
  });

  afterEach(async () => {
    await app.close();
    for (const householdId of householdIds) {
      const row = await prisma.household.findUnique({
        where: { id: householdId },
        select: { ownerAccountId: true },
      });
      if (row) {
        await cleanupTestHousehold(prisma, householdId, row.ownerAccountId);
      }
    }
    await prisma.plan.deleteMany({
      where: { code: { startsWith: codePrefix } },
    });
    await prisma.adminSession.deleteMany({
      where: { adminUserId: { in: [adminUserId, editorUserId] } },
    });
    await prisma.adminUser.deleteMany({
      where: { id: { in: [adminUserId, editorUserId] } },
    });
    await raw.$disconnect();
  });

  async function createAdmin(role: 'ADMIN' | 'EDITOR', tag: string) {
    const user = await prisma.adminUser.create({
      data: {
        email: `${tag}-${codePrefix.toLowerCase()}@nomogreen.test`,
        passwordHash: bcrypt.hashSync(PASSWORD, 4),
        displayName: `Người ${tag}`,
        role,
        isActive: true,
      },
    });
    return user.id;
  }

  async function login(tag: 'admin' | 'editor'): Promise<LoginResponse> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: {
        'cf-connecting-ip': tag === 'admin' ? '198.51.100.20' : '198.51.100.21',
      },
      payload: {
        email: `${tag}-${codePrefix.toLowerCase()}@nomogreen.test`,
        password: PASSWORD,
      },
    });
    expect(response.statusCode).toBe(200);
    return jsonOf<LoginResponse>(response);
  }

  function auth(token: string) {
    return { authorization: `Bearer ${token}` };
  }

  it('guards every admin billing route by admin role and token type', async () => {
    const householdToken = await jwt.signAsync({
      sub: 'acc-1',
      householdId: household.householdId,
      role: 'ADMIN',
      sessionId: 'household-session',
    });
    const routes = [
      { method: 'GET' as const, url: '/api/v1/admin/plans' },
      { method: 'GET' as const, url: '/api/v1/admin/subscriptions' },
      { method: 'GET' as const, url: '/api/v1/admin/households' },
      {
        method: 'GET' as const,
        url: `/api/v1/admin/households/${household.householdId}`,
      },
    ];
    for (const route of routes) {
      const anonymous = await app.inject(route);
      expect(anonymous.statusCode).toBe(401);
      const household = await app.inject({
        ...route,
        headers: auth(householdToken),
      });
      expect(household.statusCode).toBe(401);
      const editor = await app.inject({
        ...route,
        headers: auth(editorToken),
      });
      expect(editor.statusCode).toBe(403);
      const admin = await app.inject({
        ...route,
        headers: auth(adminToken),
      });
      expect(
        admin.statusCode,
        `${route.method} ${route.url} -> ${admin.body}`,
      ).toBe(200);
    }
  });

  it('creates and updates plans; locks FREE price and unique codes', async () => {
    const code = `${codePrefix}-PRO`;
    const create = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/plans',
      headers: auth(adminToken),
      payload: {
        code,
        name: 'Gói kiểm thử',
        description: 'Mô tả',
        monthlyPriceVnd: 59000,
        questionLimit: 160,
        scanLimit: 90,
        status: 'ACTIVE',
      },
    });
    expect(create.statusCode).toBe(201);
    const created = jsonOf<{ id: string; code: string }>(create);
    expect(created.code).toBe(code);

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/plans',
      headers: auth(adminToken),
      payload: {
        code,
        name: 'Trùng mã',
        monthlyPriceVnd: 59000,
        questionLimit: 160,
        scanLimit: 90,
        status: 'ACTIVE',
      },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toMatchObject({ code: 'PLAN_CODE_TAKEN' });

    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/plans/${created.id}`,
      headers: auth(adminToken),
      payload: { name: 'Gói đã sửa', questionLimit: null },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      name: 'Gói đã sửa',
      questionLimit: null,
    });

    const free = await prisma.plan.findUniqueOrThrow({
      where: { code: 'FREE' },
    });
    const locked = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/plans/${free.id}`,
      headers: auth(adminToken),
      payload: { monthlyPriceVnd: 1 },
    });
    expect(locked.statusCode).toBe(409);
    expect(locked.json()).toMatchObject({ code: 'FREE_PLAN_LOCKED' });

    const assigned = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/households/${household.householdId}/subscriptions`,
      headers: auth(adminToken),
      payload: { planId: created.id, months: 1, amountVnd: 59000 },
    });
    expect(assigned.statusCode).toBe(201);
    const emptyPlan = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/plans',
      headers: auth(adminToken),
      payload: {
        code: `${codePrefix}-EMPTY`,
        name: 'Gói rỗng',
        monthlyPriceVnd: 0,
        questionLimit: null,
        scanLimit: null,
        status: 'ACTIVE',
      },
    });
    const emptyCreated = jsonOf<{ id: string }>(emptyPlan);
    expect(emptyPlan.statusCode).toBe(201);
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/plans',
      headers: auth(adminToken),
    });
    expect(list.statusCode).toBe(200);
    const planRows =
      jsonOf<Array<{ id: string; householdCount: number }>>(list);
    expect(
      planRows.find((plan) => plan.id === created.id)?.householdCount,
    ).toBe(1);
    expect(
      planRows.find((plan) => plan.id === emptyCreated.id)?.householdCount,
    ).toBe(0);
  });

  it('approves, rejects stale decisions, records last approval and cancels', async () => {
    const coBan = await prisma.plan.findUniqueOrThrow({
      where: { code: 'CO-BAN' },
    });
    const request = await subscriptions.request(household.householdId, {
      planId: coBan.id,
      months: 1,
    });

    const pending = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/subscriptions?view=pending&search=${encodeURIComponent(household.loginIdentifier)}`,
      headers: auth(adminToken),
    });
    expect(pending.statusCode).toBe(200);
    const pendingBody = jsonOf<{
      items: Array<{
        id: string;
        transferContent: string;
        lastApproved: { decidedAt: string; amountVnd: number } | null;
      }>;
      counts: { pending: number; active: number; attention: number };
    }>(pending);
    expect(pendingBody.items).toHaveLength(1);
    expect(pendingBody.items[0]).toMatchObject({
      id: request.id,
      transferContent: transferContentOf(household.householdId),
      lastApproved: null,
    });
    expect(pendingBody.counts.pending).toBeGreaterThanOrEqual(1);

    const stale = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${request.id}/approve`,
      headers: auth(adminToken),
      payload: {
        planId: coBan.id,
        months: 2,
        priceVnd: coBan.monthlyPriceVnd,
        amountVnd: coBan.monthlyPriceVnd,
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: 'SUBSCRIPTION_CHANGED' });

    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${request.id}/approve`,
      headers: auth(adminToken),
      payload: {
        planId: coBan.id,
        months: request.months,
        priceVnd: request.priceVnd,
        amountVnd: request.priceVnd,
        note: 'Đã nhận',
      },
    });
    expect(approved.statusCode).toBe(201);
    const approvedBody = jsonOf<{
      status: string;
      startsOn: string;
      expiresOn: string;
      amountVnd: number;
    }>(approved);
    expect(approvedBody).toMatchObject({
      status: 'ACTIVE',
      startsOn: TODAY,
      expiresOn: '2027-01-23',
      amountVnd: coBan.monthlyPriceVnd,
    });

    const again = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${request.id}/approve`,
      headers: auth(adminToken),
      payload: {
        planId: coBan.id,
        months: request.months,
        priceVnd: request.priceVnd,
        amountVnd: request.priceVnd,
      },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ code: 'SUBSCRIPTION_NOT_PENDING' });

    const noNote = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${request.id}/cancel`,
      headers: auth(adminToken),
      payload: { note: '' },
    });
    expect(noNote.statusCode).toBe(400);
    const blankNote = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${request.id}/cancel`,
      headers: auth(adminToken),
      payload: { note: '   ' },
    });
    expect(blankNote.statusCode).toBe(400);
    expect(blankNote.json()).toMatchObject({ code: 'NOTE_REQUIRED' });
    const canceled = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${request.id}/cancel`,
      headers: auth(adminToken),
      payload: { note: 'Khách muốn gỡ' },
    });
    expect(canceled.statusCode).toBe(201);
    expect(canceled.json()).toMatchObject({ status: 'CANCELED' });

    const nextRequest = await subscriptions.request(household.householdId, {
      planId: coBan.id,
      months: 1,
    });
    const pendingAgain = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/subscriptions?view=pending&search=${encodeURIComponent(household.loginIdentifier)}`,
      headers: auth(adminToken),
    });
    const pendingAgainBody = jsonOf<{
      items: Array<{
        id: string;
        lastApproved: { decidedAt: string; amountVnd: number } | null;
      }>;
    }>(pendingAgain);
    expect(pendingAgainBody.items[0]?.id).toBe(nextRequest.id);
    expect(pendingAgainBody.items[0]?.lastApproved).toMatchObject({
      decidedAt: NOW.toISOString(),
      amountVnd: coBan.monthlyPriceVnd,
    });

    const assignWithPending = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/households/${household.householdId}/subscriptions`,
      headers: auth(adminToken),
      payload: {
        planId: coBan.id,
        months: 1,
        amountVnd: coBan.monthlyPriceVnd,
      },
    });
    expect(assignWithPending.statusCode).toBe(409);
    expect(assignWithPending.json()).toMatchObject({
      code: 'HOUSEHOLD_HAS_PENDING',
    });

    const rejectBlank = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${nextRequest.id}/reject`,
      headers: auth(adminToken),
      payload: { note: '  ' },
    });
    expect(rejectBlank.statusCode).toBe(400);
    const rejected = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/subscriptions/${nextRequest.id}/reject`,
      headers: auth(adminToken),
      payload: { note: 'Chưa thấy chuyển khoản' },
    });
    expect(rejected.statusCode).toBe(201);
    expect(rejected.json()).toMatchObject({
      status: 'REJECTED',
      note: 'Chưa thấy chuyển khoản',
    });
  });

  it('lists attention within 14 days, finds households by transfer code and shows detail', async () => {
    const coBan = await prisma.plan.findUniqueOrThrow({
      where: { code: 'CO-BAN' },
    });
    await prisma.subscription.create({
      data: {
        householdId: household.householdId,
        planId: coBan.id,
        months: 1,
        priceVnd: coBan.monthlyPriceVnd,
        amountVnd: coBan.monthlyPriceVnd,
        status: 'ACTIVE',
        startsOn: dateStringToUtcDate(addDaysToDateString(TODAY, -20)),
        expiresOn: dateStringToUtcDate(addDaysToDateString(TODAY, 5)),
      },
    });
    const attention = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/subscriptions?view=attention&search=${encodeURIComponent(household.loginIdentifier)}`,
      headers: auth(adminToken),
    });
    expect(attention.statusCode).toBe(200);
    const attentionBody = jsonOf<{
      items: Array<{ householdId: string; expiresOn: string }>;
      total: number;
    }>(attention);
    expect(attentionBody.total).toBe(1);
    expect(attentionBody.items[0]?.householdId).toBe(household.householdId);
    expect(attentionBody.items[0]?.expiresOn).toBe('2026-12-29');

    const byTransfer = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/households?search=${encodeURIComponent(transferContentOf(household.householdId))}`,
      headers: auth(adminToken),
    });
    expect(byTransfer.statusCode).toBe(200);
    const householdsBody = jsonOf<{
      items: Array<{ id: string; transferContent: string }>;
      total: number;
    }>(byTransfer);
    expect(householdsBody.total).toBe(1);
    expect(householdsBody.items[0]).toMatchObject({
      id: household.householdId,
      email: household.loginIdentifier,
      phone: null,
      transferContent: transferContentOf(household.householdId),
    });

    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/households/${household.householdId}`,
      headers: auth(adminToken),
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = jsonOf<{
      household: { id: string };
      snapshot: { plan: { code: string } };
      pending: unknown;
      subscriptions: unknown[];
      plans: Array<{ plan: { id: string }; preview: { startsOn: string } }>;
    }>(detail);
    expect(detailBody.household.id).toBe(household.householdId);
    expect(detailBody.snapshot.plan.code).toBe('CO-BAN');
    expect(detailBody.pending).toBeNull();
    expect(detailBody.subscriptions).toHaveLength(1);
    expect(detailBody.plans.length).toBeGreaterThan(0);

    for (const query of ['limit=51', 'view=unknown', 'page=0']) {
      const invalid = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/subscriptions?${query}`,
        headers: auth(adminToken),
      });
      expect(invalid.statusCode).toBe(400);
    }
  });
});
