import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { type Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../../../app.module.js';
import { CLOCK } from '../../../../shared/clock/clock.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import {
  computeSafeFrom,
  DAY_MS,
  parseSingleAppliedAt,
  toVnDateString,
} from '../../domain/safety-time.js';
import { SafetyDecisionService } from '../safety-decision.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
const SAFETY_NOW = new Date('2026-12-21T03:00:00.000Z'); // 10:00 VN

interface TestHousehold {
  token: string;
  accountId: string;
  householdId: string;
  headers: Record<string, string>;
}

interface TestUnit {
  farmId: string;
  siteId: string;
  unitId: string;
  speciesId: string;
  speciesLabel: string;
  domain: 'CROP' | 'LIVESTOCK' | 'AQUA';
}

describeDb('SafetyDecision API + Capture + Advisory integration', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaClient;
  const runId = uuidv7().replace(/-/g, '').slice(-8);
  const households: TestHousehold[] = [];
  const createdFarmIds: string[] = [];
  const createdSiteIds: string[] = [];
  const createdUnitIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdCriteriaIds: string[] = [];
  const createdCarePlanIds: string[] = [];
  let cropProductKey: string;
  let cropProductName: string;
  let unapprovedProductKey: string;
  let missingWithholdProductKey: string;
  let missingWithholdProductName: string;
  let criteriaKey: string;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.NODE_ENV = 'test';
    process.env.OUTBOX_WORKER_ENABLED = 'false';
    process.env.WEATHER_SCHEDULER_ENABLED = 'false';
    process.env.WEATHER_PROVIDER = 'local';
    process.env.CARE_REMINDER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_ENABLED = 'false';
    process.env.COOKIE_SECURE = 'false';
    process.env.JWT_ACCESS_SECRET = 'integration-test-access-secret-123456';
    process.env.AI_PROVIDER = 'local';

    prisma = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await prisma.$connect();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CLOCK)
      .useValue({ now: () => SAFETY_NOW })
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    const cropProduct = await prisma.product.create({
      data: {
        id: uuidv7(),
        productKey: `TEST_CROP_${runId}`,
        version: 1,
        name: `FixturePesticide ${runId}`,
        activeIngredient: 'Abamectin test',
        sources: [{ title: 'Fixture nội bộ test' }],
        status: 'APPROVED',
        targetUses: {
          create: [
            {
              id: uuidv7(),
              speciesId: 'CROP_CUCUMBER',
              targetLabel: 'Dưa leo',
              outputType: 'PRODUCE',
              withholdDays: 6,
              contraindicated: false,
            },
            {
              id: uuidv7(),
              speciesId: null,
              targetLabel: 'Gia cầm/lợn thịt',
              outputType: 'MEAT',
              withholdDays: 14,
              contraindicated: false,
            },
            {
              id: uuidv7(),
              speciesId: null,
              targetLabel: 'Gà đẻ trứng',
              outputType: 'EGG',
              withholdDays: null,
              contraindicated: true,
              note: 'Không dùng cho gà đang đẻ',
            },
            {
              id: uuidv7(),
              speciesId: null,
              targetLabel: 'Đàn lấy sữa',
              outputType: 'MILK',
              withholdDays: null,
              contraindicated: false,
            },
          ],
        },
      },
    });
    cropProductKey = cropProduct.productKey;
    cropProductName = cropProduct.name;
    createdProductIds.push(cropProduct.id);

    const unapproved = await prisma.product.create({
      data: {
        id: uuidv7(),
        productKey: `TEST_DRAFT_${runId}`,
        version: 1,
        name: `FixtureDraft ${runId}`,
        activeIngredient: 'Draft test',
        sources: [{ title: 'Fixture draft' }],
        status: 'DRAFT',
        targetUses: {
          create: [
            {
              id: uuidv7(),
              speciesId: 'CROP_CUCUMBER',
              targetLabel: 'Dưa leo',
              outputType: 'PRODUCE',
              withholdDays: 5,
              contraindicated: false,
            },
          ],
        },
      },
    });
    unapprovedProductKey = unapproved.productKey;
    createdProductIds.push(unapproved.id);

    const missingWithhold = await prisma.product.create({
      data: {
        id: uuidv7(),
        productKey: `TEST_NOPHI_${runId}`,
        version: 1,
        name: `FixtureNoPhi ${runId}`,
        activeIngredient: 'No PHI test',
        sources: [{ title: 'Fixture no PHI' }],
        status: 'APPROVED',
        targetUses: {
          create: [
            {
              id: uuidv7(),
              speciesId: 'CROP_CUCUMBER',
              targetLabel: 'Dưa leo',
              outputType: 'PRODUCE',
              withholdDays: null,
              contraindicated: false,
            },
          ],
        },
      },
    });
    missingWithholdProductKey = missingWithhold.productKey;
    missingWithholdProductName = missingWithhold.name;
    createdProductIds.push(missingWithhold.id);

    criteriaKey = `TEST_VIETGAP_${runId}`;
    const criteria = await prisma.standardsCriteria.create({
      data: {
        id: uuidv7(),
        key: criteriaKey,
        version: 1,
        title: `Checklist nội bộ test ${runId}`,
        description: 'Mô tả tiêu chí nội bộ test',
        requires: [
          {
            key: 'PRODUCTION_SITE',
            title: 'Có hồ sơ khu vực sản xuất',
            ruleType: 'SITE_RECORD',
          },
          {
            key: 'JOURNAL',
            title: 'Có nhật ký sản xuất',
            ruleType: 'JOURNAL_EVENT',
          },
          {
            key: 'INPUT_SAFETY',
            title: 'Vật tư có kiểm tra an toàn',
            ruleType: 'INPUT_SAFETY',
          },
          {
            key: 'HARVEST_WITHHOLD',
            title: 'Không còn thời gian cách ly',
            ruleType: 'NO_ACTIVE_WITHHOLD',
          },
        ],
        sources: [{ title: `Nguồn tiêu chí test ${runId}`, publisher: 'Test' }],
        status: 'APPROVED',
      },
    });
    createdCriteriaIds.push(criteria.id);
    const draftCriteria = await prisma.standardsCriteria.create({
      data: {
        id: uuidv7(),
        key: criteriaKey,
        version: 2,
        title: 'Bản nháp chưa duyệt',
        description: 'Không được sử dụng',
        requires: [],
        sources: [{ title: 'Bản nháp' }],
        status: 'DRAFT',
      },
    });
    createdCriteriaIds.push(draftCriteria.id);
  });

  afterAll(async () => {
    if (!TEST_DATABASE_URL) return;
    const householdIds = households.map((item) => item.householdId);
    const accountIds = households.map((item) => item.accountId);
    if (householdIds.length > 0) {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "SafetyCheck" DISABLE TRIGGER "SafetyCheck_append_only"',
      );
      try {
        await prisma.safetyCheck.deleteMany({
          where: { householdId: { in: householdIds } },
        });
      } finally {
        await prisma.$executeRawUnsafe(
          'ALTER TABLE "SafetyCheck" ENABLE TRIGGER "SafetyCheck_append_only"',
        );
      }
      await prisma.safetyWindow.deleteMany({
        where: { householdId: { in: householdIds } },
      });
      await prisma.eventLog.deleteMany({
        where: { householdId: { in: householdIds } },
      });
      await prisma.captureSession.deleteMany({
        where: { householdId: { in: householdIds } },
      });
      await prisma.conversation.deleteMany({
        where: { householdId: { in: householdIds } },
      });
      await prisma.aiAnswerLog.deleteMany({
        where: { householdId: { in: householdIds } },
      });
      await prisma.notification.deleteMany({
        where: { householdId: { in: householdIds } },
      });
      await prisma.outboxEvent.deleteMany({
        where: { householdId: { in: householdIds } },
      });
    }
    if (createdCarePlanIds.length > 0) {
      await prisma.careTask.deleteMany({
        where: { planId: { in: createdCarePlanIds } },
      });
      await prisma.carePlan.deleteMany({
        where: { id: { in: createdCarePlanIds } },
      });
    }
    if (createdUnitIds.length > 0) {
      await prisma.productionUnit.deleteMany({
        where: { id: { in: createdUnitIds } },
      });
    }
    if (createdSiteIds.length > 0) {
      await prisma.site.deleteMany({ where: { id: { in: createdSiteIds } } });
    }
    if (createdFarmIds.length > 0) {
      await prisma.farm.deleteMany({ where: { id: { in: createdFarmIds } } });
    }
    if (createdProductIds.length > 0) {
      await prisma.product.deleteMany({
        where: { id: { in: createdProductIds } },
      });
    }
    if (createdCriteriaIds.length > 0) {
      await prisma.standardsCriteria.deleteMany({
        where: { id: { in: createdCriteriaIds } },
      });
    }
    if (householdIds.length > 0) {
      await prisma.household.deleteMany({
        where: { id: { in: householdIds } },
      });
    }
    if (accountIds.length > 0) {
      await prisma.account.deleteMany({
        where: { id: { in: accountIds } },
      });
    }
    await app?.close();
    await prisma?.$disconnect();
  });

  async function registerHousehold(label: string): Promise<TestHousehold> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        loginIdentifier: `safety-${runId}-${label}-${uuidv7()}@example.local`,
        password: 'MatKhau123',
        displayName: `Hộ test ${label}`,
        provinceCode: '01',
        communeCode: '00004',
      },
    });
    expect(response.statusCode).toBe(201);
    const body = response.json() as {
      accessToken: string;
      account: { accountId: string };
      household: { householdId: string };
    };
    const household: TestHousehold = {
      token: body.accessToken,
      accountId: body.account.accountId,
      householdId: body.household.householdId,
      headers: { authorization: `Bearer ${body.accessToken}` },
    };
    households.push(household);
    return household;
  }

  async function createUnit(
    household: TestHousehold,
    options: {
      speciesId?: string;
      speciesLabel?: string;
      domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
      siteName?: string;
    } = {},
  ): Promise<TestUnit> {
    const farm = await prisma.farm.create({
      data: {
        id: uuidv7(),
        householdId: household.householdId,
        displayName: `Farm ${runId}`,
        provinceCode: '01',
        communeCode: '00004',
        isDefault: true,
      },
    });
    createdFarmIds.push(farm.id);
    const site = await prisma.site.create({
      data: {
        id: uuidv7(),
        farmId: farm.id,
        type: options.domain === 'AQUA' ? 'AO' : 'LUONG',
        name: options.siteName ?? `Khu ${runId}`,
      },
    });
    createdSiteIds.push(site.id);
    const speciesLabel = options.speciesLabel ?? 'Dưa leo';
    const unit = await prisma.productionUnit.create({
      data: {
        id: uuidv7(),
        siteId: site.id,
        domain: options.domain ?? 'CROP',
        speciesId: options.speciesId ?? 'CROP_CUCUMBER',
        speciesLabel,
        catalogStatus: 'VERIFIED',
        startDate: SAFETY_NOW,
      },
    });
    createdUnitIds.push(unit.id);
    return {
      farmId: farm.id,
      siteId: site.id,
      unitId: unit.id,
      speciesId: options.speciesId ?? 'CROP_CUCUMBER',
      speciesLabel,
      domain: options.domain ?? 'CROP',
    };
  }

  async function postCheck(
    household: TestHousehold,
    payload: Record<string, unknown>,
  ) {
    return app.inject({
      method: 'POST',
      url: '/api/v1/safety/checks',
      headers: household.headers,
      payload,
    });
  }

  async function createCareTask(
    household: TestHousehold,
    unit: TestUnit,
    taskType: string,
    options: { status?: 'PENDING' | 'SKIPPED' | 'OVERDUE' } = {},
  ) {
    let plan = await prisma.carePlan.findFirst({
      where: {
        householdId: household.householdId,
        unitId: unit.unitId,
        status: 'ACTIVE',
      },
    });
    if (!plan) {
      plan = await prisma.carePlan.create({
        data: {
          id: uuidv7(),
          householdId: household.householdId,
          unitId: unit.unitId,
          templateId: uuidv7(),
          templateVersion: 1,
          status: 'ACTIVE',
          startDate: new Date('2026-12-20T00:00:00.000Z'),
          confirmedAt: SAFETY_NOW,
        },
      });
      createdCarePlanIds.push(plan.id);
    }
    const task = await prisma.careTask.create({
      data: {
        id: uuidv7(),
        planId: plan.id,
        unitId: unit.unitId,
        title: `Việc ${taskType}`,
        taskType,
        dueDate: new Date('2026-12-21T00:00:00.000Z'),
        status: options.status ?? 'PENDING',
        safetyRequired: true,
      },
    });
    return task;
  }

  async function createApplicationDraft(
    household: TestHousehold,
    unit: TestUnit,
    text: string,
    patch: Record<string, unknown>,
  ) {
    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/capture/sessions',
      headers: household.headers,
      payload: { unitId: unit.unitId },
    });
    expect(sessionResponse.statusCode).toBe(201);
    const sessionId = sessionResponse.json().sessionId as string;
    const turnResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/turns`,
      headers: household.headers,
      payload: { text },
    });
    expect(turnResponse.statusCode).toBe(201);
    const turnBody = turnResponse.json();
    expect(turnBody.state).toBe('CONFIRMING');
    const drafts = await prisma.entityDraft.findMany({
      where: { sessionId, entityType: 'EVENT_LOG' },
    });
    expect(drafts.length).toBeGreaterThan(0);
    for (const draft of drafts) {
      const payload = {
        ...(draft.payload as Record<string, unknown>),
        ...patch,
      };
      await prisma.entityDraft.update({
        where: { id: draft.id },
        data: { payload: payload as Prisma.InputJsonValue },
      });
    }
    return { sessionId, draftVersion: turnBody.draftVersion as number };
  }

  it('never returns A when withholdDays is null/missing, product unknown/unapproved or required data absent', async () => {
    const household = await registerHousehold('missing');
    const unit = await createUnit(household);

    const nullPhi = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: missingWithholdProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
    });
    expect(nullPhi.statusCode).toBe(201);
    expect(nullPhi.json()).toMatchObject({
      verdict: 'B',
      withholdDays: null,
    });
    expect(nullPhi.json().reasonCodes).toContain('WITHHOLD_DAYS_MISSING');
    expect(nullPhi.json().safeFrom).toBeUndefined();
    expect(nullPhi.json().dataCompleteness).toBeLessThan(100);

    const unapproved = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: unapprovedProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
    });
    expect(unapproved.statusCode).toBe(201);
    expect(unapproved.json().verdict).toBe('B');
    expect(unapproved.json().reasonCodes).toContain('PRODUCT_NOT_APPROVED');
    expect(unapproved.json().safeFrom).toBeUndefined();

    const unknown = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: `NO_SUCH_${runId}`,
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
    });
    expect(unknown.json().verdict).toBe('B');
    expect(unknown.json().reasonCodes).toContain('PRODUCT_NOT_FOUND');

    const missingProduct = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
    });
    expect(missingProduct.json().verdict).toBe('B');
    expect(missingProduct.json().reasonCodes).toContain('PRODUCT_REQUIRED');

    const missingAppliedAt = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
    });
    expect(missingAppliedAt.json().verdict).toBe('B');
    expect(missingAppliedAt.json().reasonCodes).toContain(
      'APPLIED_AT_REQUIRED',
    );

    const missingOutputType = await postCheck(household, {
      checkType: 'PRE_ACTION',
      productKey: cropProductKey,
      productVersion: 1,
      appliedAt: '2026-12-15',
    });
    expect(missingOutputType.json().verdict).toBe('B');
    expect(missingOutputType.json().reasonCodes).toContain(
      'OUTPUT_TYPE_REQUIRED',
    );

    expect(
      await prisma.safetyWindow.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);
    const checks = await prisma.safetyCheck.findMany({
      where: { householdId: household.householdId },
    });
    expect(checks.length).toBe(6);
    expect(checks.every((check) => check.verdict !== 'A')).toBe(true);
  });

  it('returns C with reasonCodes for contraindicated output types and never creates windows for API checks', async () => {
    const household = await registerHousehold('contra');
    const unit = await createUnit(household);

    const response = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'EGG',
      appliedAt: '2026-12-15',
    });
    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.verdict).toBe('C');
    expect(body.reasonCodes).toContain('CONTRAINDICATED');
    expect(body.reasonCodes.length).toBeGreaterThan(0);
    expect(body.safeFrom).toBeUndefined();
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);
    expect(
      await prisma.safetyCheck.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(1);
  });

  it('evaluates multiple output types and multiple doses with date-only 23:59 VN rule', async () => {
    const household = await registerHousehold('multi');
    const unit = await createUnit(household);

    const meat = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'MEAT',
      appliedAt: '2026-12-15',
    });
    const produce = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
    });
    const egg = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'EGG',
      appliedAt: '2026-12-15',
    });
    expect(meat.json().verdict).toBe('A');
    expect(meat.json().withholdDays).toBe(14);
    expect(meat.json().safeFrom).toBe('2026-12-29T16:59:00.000Z');
    expect(produce.json().verdict).toBe('A');
    expect(produce.json().withholdDays).toBe(6);
    expect(produce.json().safeFrom).toBe('2026-12-21T16:59:00.000Z');
    expect(produce.json().appliedAt).toBe('2026-12-15T16:59:00.000Z');
    expect(egg.json().verdict).toBe('C');

    const doses = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      doses: ['2026-12-14T08:00:00+07:00', '2026-12-16T17:00:00+07:00'],
    });
    expect(doses.json().verdict).toBe('A');
    expect(doses.json().appliedAt).toBe('2026-12-16T10:00:00.000Z');
    expect(doses.json().safeFrom).toBe('2026-12-22T10:00:00.000Z');
    expect(doses.json().remainingDays).toBeGreaterThanOrEqual(0);

    const recentIso = new Date(SAFETY_NOW.getTime() - DAY_MS).toISOString();
    const preHarvestActive = await postCheck(household, {
      checkType: 'PRE_HARVEST',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: recentIso,
    });
    expect(preHarvestActive.json().verdict).toBe('C');
    expect(preHarvestActive.json().checkType).toBe('PRE_HARVEST');
    expect(preHarvestActive.json().reasonCodes).toContain(
      'ACTIVE_WITHHOLD_WINDOW',
    );
    expect(preHarvestActive.json().remainingDays).toBeGreaterThan(0);
    const storedActive = await prisma.safetyCheck.findUniqueOrThrow({
      where: { id: preHarvestActive.json().checkId },
    });
    expect(storedActive.checkType).toBe('PRE_HARVEST');
    expect(produce.json().checkType).toBe('PRE_ACTION');

    const oldIso = new Date(SAFETY_NOW.getTime() - 30 * DAY_MS).toISOString();
    const preHarvestSafe = await postCheck(household, {
      checkType: 'PRE_HARVEST',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: oldIso,
    });
    expect(preHarvestSafe.json().verdict).toBe('A');
    expect(preHarvestSafe.json().checkType).toBe('PRE_HARVEST');
    expect(preHarvestSafe.json().reasonCodes).toContain(
      'SAFE_PER_RECORDED_DATA',
    );
    expect(preHarvestSafe.json().remainingDays).toBe(0);
  });

  it('rejects impossible appliedAt calendar datetime with 400', async () => {
    const household = await registerHousehold('baddate');
    const unit = await createUnit(household);
    const invalid = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: unit.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: '2026-02-31T10:00',
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().code).toBe('INVALID_APPLIED_AT');
  });

  it('scopes siteId ownership and active windows by site, excluding SUPERSEDED', async () => {
    const household = await registerHousehold('sitescope');
    const unitA = await createUnit(household, { siteName: 'Khu A' });
    const unitB = await createUnit(household, { siteName: 'Khu B' });
    const other = await registerHousehold('sitescope-other');
    const otherUnit = await createUnit(other, { siteName: 'Khu khác' });

    const windowId = uuidv7();
    await prisma.safetyWindow.create({
      data: {
        id: windowId,
        householdId: household.householdId,
        unitId: unitA.unitId,
        sourceEventId: uuidv7(),
        outputType: 'PRODUCE',
        productKey: cropProductKey,
        productVersion: 1,
        withholdDays: 6,
        appliedAt: SAFETY_NOW,
        safeFrom: new Date(SAFETY_NOW.getTime() + 5 * DAY_MS),
        status: 'ACTIVE',
        policyVersion: 'safety.mvp1.1',
      },
    });

    const crossStandards = await postCheck(household, {
      checkType: 'STANDARDS',
      siteId: otherUnit.siteId,
      criteriaKey,
      criteriaVersion: 1,
    });
    expect(crossStandards.statusCode).toBe(404);

    const crossPreHarvest = await postCheck(household, {
      checkType: 'PRE_HARVEST',
      siteId: otherUnit.siteId,
      outputType: 'PRODUCE',
    });
    expect(crossPreHarvest.statusCode).toBe(404);

    const crossPreAction = await postCheck(household, {
      checkType: 'PRE_ACTION',
      siteId: otherUnit.siteId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
    });
    expect(crossPreAction.statusCode).toBe(404);

    const siteBStandards = await postCheck(household, {
      checkType: 'STANDARDS',
      siteId: unitB.siteId,
      criteriaKey,
      criteriaVersion: 1,
    });
    expect(siteBStandards.statusCode).toBe(201);
    expect(siteBStandards.json().reasonCodes).not.toContain(
      'ACTIVE_WITHHOLD_WINDOW',
    );
    const harvestRuleB = siteBStandards
      .json()
      .checklist.find(
        (item: { key: string }) => item.key === 'HARVEST_WITHHOLD',
      );
    expect(harvestRuleB?.reasonCodes).not.toContain('ACTIVE_WITHHOLD_WINDOW');

    const siteBPreHarvest = await postCheck(household, {
      checkType: 'PRE_HARVEST',
      siteId: unitB.siteId,
      outputType: 'PRODUCE',
    });
    expect(siteBPreHarvest.statusCode).toBe(201);
    expect(siteBPreHarvest.json().reasonCodes).toContain('NO_SAFETY_DATA');
    expect(siteBPreHarvest.json().reasonCodes).not.toContain(
      'ACTIVE_WITHHOLD_WINDOW',
    );
    const storedSiteBCheck = await prisma.safetyCheck.findUniqueOrThrow({
      where: { id: siteBPreHarvest.json().checkId },
    });
    expect(storedSiteBCheck.siteId).toBe(unitB.siteId);

    const siteAStandards = await postCheck(household, {
      checkType: 'STANDARDS',
      siteId: unitA.siteId,
      criteriaKey,
      criteriaVersion: 1,
    });
    expect(siteAStandards.statusCode).toBe(201);
    const harvestRuleA = siteAStandards
      .json()
      .checklist.find(
        (item: { key: string }) => item.key === 'HARVEST_WITHHOLD',
      );
    expect(harvestRuleA?.reasonCodes).toContain('ACTIVE_WITHHOLD_WINDOW');
    expect(harvestRuleA?.status).toBe('Thiếu');

    await prisma.safetyWindow.update({
      where: { id: windowId },
      data: { status: 'SUPERSEDED' },
    });
    const afterSuperseded = await postCheck(household, {
      checkType: 'STANDARDS',
      siteId: unitA.siteId,
      criteriaKey,
      criteriaVersion: 1,
    });
    expect(afterSuperseded.statusCode).toBe(201);
    const harvestAfterSuperseded = afterSuperseded
      .json()
      .checklist.find(
        (item: { key: string }) => item.key === 'HARVEST_WITHHOLD',
      );
    expect(harvestAfterSuperseded?.reasonCodes).not.toContain(
      'ACTIVE_WITHHOLD_WINDOW',
    );

    await prisma.safetyWindow.update({
      where: { id: windowId },
      data: { status: 'EXPIRED' },
    });
    const contextState = await app
      .get(SafetyDecisionService)
      .getLatestSafetyState(household.householdId, [unitA.unitId]);
    expect(contextState.windows).toEqual([]);
  });

  it('captures cà chua/cà rốt as PRODUCE with windows and answers harvest question', async () => {
    const household = await registerHousehold('produce');
    const tomato = await createUnit(household, {
      siteName: 'Vườn cà chua',
      speciesLabel: 'Cà chua',
    });
    const carrot = await createUnit(household, {
      siteName: 'Vườn cà rốt',
      speciesLabel: 'Cà rốt',
    });
    for (const [unit, label] of [
      [tomato, 'cà chua'],
      [carrot, 'cà rốt'],
    ] as const) {
      const sessionResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/capture/sessions',
        headers: household.headers,
        payload: { unitId: unit.unitId },
      });
      expect(sessionResponse.statusCode).toBe(201);
      const sessionId = sessionResponse.json().sessionId as string;
      const turnResponse = await app.inject({
        method: 'POST',
        url: `/api/v1/capture/sessions/${sessionId}/turns`,
        headers: household.headers,
        payload: { text: `Hôm qua phun ${cropProductName} cho ${label}` },
      });
      expect(turnResponse.statusCode).toBe(201);
      const turn = turnResponse.json();
      expect(turn.drafts[0].payload).toMatchObject({
        intent: 'record_input_application',
        outputType: 'PRODUCE',
        productKey: cropProductKey,
        unitId: unit.unitId,
      });
      const confirmResponse = await app.inject({
        method: 'POST',
        url: `/api/v1/capture/sessions/${sessionId}/confirm`,
        headers: household.headers,
        payload: {
          draftVersion: turn.draftVersion,
          idempotencyKey: `capture-produce-${uuidv7()}`,
        },
      });
      expect(confirmResponse.statusCode).toBe(201);
      const window = await prisma.safetyWindow.findFirst({
        where: {
          householdId: household.householdId,
          unitId: unit.unitId,
        },
      });
      expect(window?.outputType).toBe('PRODUCE');
    }

    const askByUnit = await app.inject({
      method: 'POST',
      url: '/api/v1/advisory/questions',
      headers: household.headers,
      payload: {
        question:
          'Tôi đã phun thuốc hôm qua cho cà chua, bao giờ thu hoạch được?',
        unitId: tomato.unitId,
      },
    });
    expect(askByUnit.statusCode).toBe(201);
    expect(askByUnit.json().answer.answerKind).toBe('REFUSED');
    expect(askByUnit.json().answer.text).toContain('rau quả');
    expect(askByUnit.json().answer.text).toContain('Thời gian cách ly đến');

    const askByText = await app.inject({
      method: 'POST',
      url: '/api/v1/advisory/questions',
      headers: household.headers,
      payload: {
        question:
          'Tôi trồng cà chua, đã phun thuốc hôm qua, bao giờ thu hoạch được?',
      },
    });
    expect(askByText.statusCode).toBe(201);
    expect(askByText.json().answer.answerKind).toBe('REFUSED');
    expect(askByText.json().answer.text).toContain('rau quả');
    expect(askByText.json().answer.text).not.toContain('AQUA');
  });

  it('commits Capture record_input_application with EventLog + SafetyWindow + outbox, then answers harvest question with data', async () => {
    const household = await registerHousehold('capture');
    const unit = await createUnit(household);

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/capture/sessions',
      headers: household.headers,
      payload: { unitId: unit.unitId },
    });
    expect(sessionResponse.statusCode).toBe(201);
    const sessionId = sessionResponse.json().sessionId as string;

    const turnResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/turns`,
      headers: household.headers,
      payload: { text: `Hôm qua phun ${cropProductName} cho dưa leo` },
    });
    expect(turnResponse.statusCode).toBe(201);
    const turnBody = turnResponse.json();
    expect(turnBody.state).toBe('CONFIRMING');
    expect(turnBody.discardReason).toBeNull();
    expect(turnBody.drafts[0].payload).toMatchObject({
      intent: 'record_input_application',
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      unitId: unit.unitId,
    });
    expect(turnBody.drafts[0].missingRequired).toEqual([]);

    const confirmResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/confirm`,
      headers: household.headers,
      payload: {
        draftVersion: turnBody.draftVersion,
        idempotencyKey: `capture-safety-${uuidv7()}`,
      },
    });
    expect(confirmResponse.statusCode).toBe(201);
    expect(confirmResponse.json().createdRefs.length).toBe(1);

    const now = new Date();
    const expectedApplied = parseSingleAppliedAt(
      toVnDateString(new Date(now.getTime() - DAY_MS)),
    ).appliedAt;
    const expectedSafeFrom = computeSafeFrom(expectedApplied, 6);

    const events = await prisma.eventLog.findMany({
      where: { householdId: household.householdId },
    });
    expect(events).toHaveLength(1);
    const event = events[0];
    if (!event) throw new Error('Expected event');
    expect(event.eventType).toBe('PESTICIDE_APPLICATION');
    expect((event.payload as Record<string, unknown>).productKey).toBe(
      cropProductKey,
    );
    expect(event.occurredAt.toISOString()).toBe(expectedApplied.toISOString());

    const windows = await prisma.safetyWindow.findMany({
      where: { householdId: household.householdId },
    });
    expect(windows).toHaveLength(1);
    const window = windows[0];
    if (!window) throw new Error('Expected window');
    expect(window).toMatchObject({
      householdId: household.householdId,
      unitId: unit.unitId,
      sourceEventId: event.id,
      outputType: 'PRODUCE',
      productKey: cropProductKey,
      productVersion: 1,
      withholdDays: 6,
      status: 'ACTIVE',
    });
    expect(window.safeFrom.toISOString()).toBe(expectedSafeFrom.toISOString());

    const outbox = await prisma.outboxEvent.findMany({
      where: { householdId: household.householdId },
      orderBy: { seq: 'asc' },
    });
    const outboxTypes = outbox.map((item) => item.type);
    expect(outboxTypes).toContain('capture.committed');
    expect(outboxTypes).toContain('safety.application.recorded');
    expect(outboxTypes).toContain('safety.window.opened');
    const windowEvent = outbox.find(
      (item) => item.type === 'safety.window.opened',
    );
    expect(windowEvent?.payload).toMatchObject({
      windowId: window.id,
      sourceEventId: event.id,
      safeFrom: expectedSafeFrom.toISOString(),
      withholdDays: 6,
      unitId: unit.unitId,
    });

    const check = await prisma.safetyCheck.findFirstOrThrow({
      where: { householdId: household.householdId, sourceEventId: event.id },
    });
    expect(check).toMatchObject({
      checkType: 'PRE_ACTION',
      verdict: 'A',
      productKey: cropProductKey,
      productVersion: 1,
      sourceEventId: event.id,
    });
    const snapshotText = JSON.stringify(check.inputSnapshot);
    expect(snapshotText).not.toContain('Abamectin test');
    expect(JSON.stringify(check.details)).not.toContain('Abamectin test');

    await expect(
      prisma.safetyCheck.update({
        where: { id: check.id },
        data: { verdict: 'C', reasonCodes: ['TAMPER'] },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.safetyCheck.delete({ where: { id: check.id } }),
    ).rejects.toThrow();

    const statusResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/safety/status?unitId=${unit.unitId}&outputType=PRODUCE`,
      headers: household.headers,
    });
    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.json().verdict).toBe('C');
    expect(statusResponse.json().reasonCodes).toContain(
      'ACTIVE_WITHHOLD_WINDOW',
    );
    expect(statusResponse.json().safeFrom).toBe(expectedSafeFrom.toISOString());
    expect(statusResponse.json().remainingDays).toBeGreaterThan(0);
    expect(statusResponse.json().windows).toHaveLength(1);

    const preHarvestStatus = await postCheck(household, {
      checkType: 'PRE_HARVEST',
      unitId: unit.unitId,
      outputType: 'PRODUCE',
    });
    expect(preHarvestStatus.statusCode).toBe(201);
    expect(preHarvestStatus.json().verdict).toBe('C');
    expect(preHarvestStatus.json().reasonCodes).toContain(
      'ACTIVE_WITHHOLD_WINDOW',
    );
    expect(preHarvestStatus.json().safeFrom).toBe(
      expectedSafeFrom.toISOString(),
    );

    const windowsResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/safety/windows?unitId=${unit.unitId}`,
      headers: household.headers,
    });
    expect(windowsResponse.statusCode).toBe(200);
    expect(windowsResponse.json()).toHaveLength(1);
    expect(windowsResponse.json()[0].windowId).toBe(window.id);

    const askResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/advisory/questions',
      headers: household.headers,
      payload: {
        question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
      },
    });
    expect(askResponse.statusCode).toBe(201);
    const askBody = askResponse.json();
    expect(askBody.answer.answerKind).toBe('REFUSED');
    // The source stays traceable without reading ids to the farmer.
    expect(JSON.stringify(askBody.answer.citations)).toContain(window.id);
    expect(askBody.answer.text).not.toContain(window.id);
    expect(askBody.answer.text).toContain('Thời gian cách ly đến');
    expect(askBody.answer.text).toContain('không thay thế xét nghiệm');
    expect(askBody.answer.kbVersion).toMatch(/^safety:/);
  });

  it('CLARIFYs without discarding when product/time missing, and supports clarification before commit', async () => {
    const household = await registerHousehold('clarify');
    const unit = await createUnit(household);

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/capture/sessions',
      headers: household.headers,
      payload: { unitId: unit.unitId },
    });
    const sessionId = sessionResponse.json().sessionId as string;

    const firstTurn = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/turns`,
      headers: household.headers,
      payload: { text: 'Phun thuốc trừ sâu cho dưa leo' },
    });
    expect(firstTurn.statusCode).toBe(201);
    expect(firstTurn.json().state).toBe('CLARIFYING');
    expect(firstTurn.json().discardReason).toBeNull();
    expect(firstTurn.json().assistantQuestion).toContain('sản phẩm');
    expect(firstTurn.json().drafts[0].missingRequired).toEqual(
      expect.arrayContaining(['product', 'appliedAt']),
    );
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);
    expect(
      await prisma.eventLog.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);

    const secondTurn = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/turns`,
      headers: household.headers,
      payload: { text: `${cropProductName} hôm qua` },
    });
    expect(secondTurn.statusCode).toBe(201);
    expect(secondTurn.json().state).toBe('CONFIRMING');
    expect(secondTurn.json().drafts[0].payload.productKey).toBe(cropProductKey);
    expect(secondTurn.json().drafts[0].missingRequired).toEqual([]);

    const confirmResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/confirm`,
      headers: household.headers,
      payload: {
        draftVersion: secondTurn.json().draftVersion,
        idempotencyKey: `capture-clarify-${uuidv7()}`,
      },
    });
    expect(confirmResponse.statusCode).toBe(201);
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(1);
  });

  it('blocks contraindicated Capture commit (no EventLog/window) and blocks missing-withhold without fake window', async () => {
    const contraHousehold = await registerHousehold('capture-contra');
    const contraUnit = await createUnit(contraHousehold, {
      speciesId: 'LIVESTOCK_CHICKEN',
      speciesLabel: 'Gà',
      domain: 'LIVESTOCK',
      siteName: 'Chuồng gà',
    });
    const contraSession = await app.inject({
      method: 'POST',
      url: '/api/v1/capture/sessions',
      headers: contraHousehold.headers,
      payload: { unitId: contraUnit.unitId },
    });
    const contraSessionId = contraSession.json().sessionId as string;
    const contraTurn = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${contraSessionId}/turns`,
      headers: contraHousehold.headers,
      payload: {
        text: `Hôm qua phun ${cropProductName} cho gà trứng`,
      },
    });
    expect(contraTurn.json().state).toBe('CONFIRMING');
    expect(contraTurn.json().drafts[0].payload.outputType).toBe('EGG');
    const contraConfirm = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${contraSessionId}/confirm`,
      headers: contraHousehold.headers,
      payload: {
        draftVersion: contraTurn.json().draftVersion,
        idempotencyKey: `capture-contra-${uuidv7()}`,
      },
    });
    expect(contraConfirm.statusCode).toBe(422);
    expect(contraConfirm.json().code).toBe('SAFETY_CONTRAINDICATED');
    expect(contraConfirm.json().details.reasonCodes).toContain(
      'CONTRAINDICATED',
    );
    expect(
      await prisma.eventLog.count({
        where: { householdId: contraHousehold.householdId },
      }),
    ).toBe(0);
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: contraHousehold.householdId },
      }),
    ).toBe(0);
    const contraCheck = await prisma.safetyCheck.findFirstOrThrow({
      where: { householdId: contraHousehold.householdId },
    });
    expect(contraCheck.verdict).toBe('C');
    expect(contraCheck.reasonCodes.length).toBeGreaterThan(0);
    const stillSession = await app.inject({
      method: 'GET',
      url: `/api/v1/capture/sessions/${contraSessionId}`,
      headers: contraHousehold.headers,
    });
    expect(stillSession.json().state).toBe('CONFIRMING');

    const noPhiHousehold = await registerHousehold('capture-nophi');
    const noPhiUnit = await createUnit(noPhiHousehold);
    const noPhiSession = await app.inject({
      method: 'POST',
      url: '/api/v1/capture/sessions',
      headers: noPhiHousehold.headers,
      payload: { unitId: noPhiUnit.unitId },
    });
    const noPhiSessionId = noPhiSession.json().sessionId as string;
    const noPhiTurn = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${noPhiSessionId}/turns`,
      headers: noPhiHousehold.headers,
      payload: {
        text: `Hôm qua phun ${missingWithholdProductName} cho dưa leo`,
      },
    });
    expect(noPhiTurn.json().state).toBe('CONFIRMING');
    const noPhiConfirm = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${noPhiSessionId}/confirm`,
      headers: noPhiHousehold.headers,
      payload: {
        draftVersion: noPhiTurn.json().draftVersion,
        idempotencyKey: `capture-nophi-${uuidv7()}`,
      },
    });
    expect(noPhiConfirm.statusCode).toBe(201);
    const noPhiEvents = await prisma.eventLog.findMany({
      where: { householdId: noPhiHousehold.householdId },
    });
    expect(noPhiEvents).toHaveLength(1);
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: noPhiHousehold.householdId },
      }),
    ).toBe(0);
    const noPhiOutbox = await prisma.outboxEvent.findMany({
      where: { householdId: noPhiHousehold.householdId },
    });
    expect(noPhiOutbox.map((item) => item.type)).toContain(
      'safety.application.recorded',
    );
    expect(noPhiOutbox.map((item) => item.type)).not.toContain(
      'safety.window.opened',
    );
    const noPhiCheck = await prisma.safetyCheck.findFirstOrThrow({
      where: { householdId: noPhiHousehold.householdId },
    });
    expect(noPhiCheck.verdict).toBe('B');
    expect(noPhiCheck.reasonCodes).toContain('WITHHOLD_DAYS_MISSING');

    const noRecordAsk = await app.inject({
      method: 'POST',
      url: '/api/v1/advisory/questions',
      headers: noPhiHousehold.headers,
      payload: {
        question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
      },
    });
    expect(noRecordAsk.statusCode).toBe(201);
    const noRecordBody = noRecordAsk.json();
    expect(noRecordBody.answer.answerKind).toBe('FALLBACK');
    expect(noRecordBody.answer.text).toContain('chưa thể kết luận');
    expect(noRecordBody.answer.text).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);

    const noPhiStatus = await app.inject({
      method: 'GET',
      url: `/api/v1/safety/status?unitId=${noPhiUnit.unitId}&outputType=PRODUCE`,
      headers: noPhiHousehold.headers,
    });
    expect(noPhiStatus.json().verdict).toBe('B');
    expect(noPhiStatus.json().reasonCodes).toContain(
      'INPUT_EVENT_MISSING_RULE_DATA',
    );
    expect(noPhiStatus.json().warnings.length).toBe(1);
  });

  it('returns CLARIFY/BLOCKED when no application was recorded instead of inventing a date', async () => {
    const household = await registerHousehold('norecord');
    await createUnit(household);
    const ask = await app.inject({
      method: 'POST',
      url: '/api/v1/advisory/questions',
      headers: household.headers,
      payload: {
        question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
      },
    });
    expect(ask.statusCode).toBe(201);
    const body = ask.json();
    expect(body.answer.answerKind).toBe('FALLBACK');
    expect(body.answer.text).toContain('chưa có ghi nhận phun thuốc');
    expect(body.answer.text).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });

  it('evaluates VietGAP internal checklist from missing to sufficient data with disclaimer', async () => {
    const household = await registerHousehold('standards');
    const unit = await createUnit(household);

    const missingResponse = await postCheck(household, {
      checkType: 'STANDARDS',
      unitId: unit.unitId,
      criteriaKey,
      criteriaVersion: 1,
    });
    expect(missingResponse.statusCode).toBe(201);
    const missing = missingResponse.json();
    expect(missing.verdict).toBe('B');
    expect(missing.criteriaKey).toBe(criteriaKey);
    expect(missing.criteriaVersion).toBe(1);
    expect(missing.dataCompleteness).toBeLessThan(100);
    expect(missing.reasonCodes).toContain('STANDARDS_DATA_INCOMPLETE');
    expect(missing.disclaimer).toContain('tham khảo, không phải chứng nhận');
    expect(
      missing.checklist.some(
        (item: { status: string }) => item.status === 'Chưa đủ dữ liệu',
      ),
    ).toBe(true);
    expect(
      missing.checklist.every(
        (item: {
          title?: string;
          reasonCodes?: unknown[];
          evidenceRefs?: unknown[];
        }) =>
          typeof item.title === 'string' &&
          Array.isArray(item.reasonCodes) &&
          Array.isArray(item.evidenceRefs),
      ),
    ).toBe(true);
    const missingByKey = Object.fromEntries(
      missing.checklist.map((item: { key: string; status: string }) => [
        item.key,
        item.status,
      ]),
    );
    expect(missingByKey.PRODUCTION_SITE).toBe('Đạt');
    expect(missingByKey.JOURNAL).toBe('Chưa đủ dữ liệu');
    expect(missingByKey.INPUT_SAFETY).toBe('Chưa đủ dữ liệu');
    expect(missingByKey.HARVEST_WITHHOLD).toBe('Chưa đủ dữ liệu');
    expect(missing.evidenceRefs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'STANDARDS_CRITERIA',
          key: criteriaKey,
          version: 1,
        }),
      ]),
    );
    const storedMissing = await prisma.safetyCheck.findUniqueOrThrow({
      where: { id: missing.checkId },
    });
    expect(storedMissing.criteriaKey).toBe(criteriaKey);
    expect(storedMissing.criteriaVersion).toBe(1);
    const storedText = JSON.stringify(storedMissing.details);
    expect(storedText).not.toContain('Mô tả tiêu chí nội bộ test');
    expect(storedText).not.toContain('Nguồn tiêu chí test');

    const plantingEvent = await prisma.eventLog.create({
      data: {
        id: uuidv7(),
        householdId: household.householdId,
        unitId: unit.unitId,
        siteId: unit.siteId,
        eventType: 'PLANTING',
        occurredAt: SAFETY_NOW,
        source: 'MANUAL',
        payload: { note: 'Trồng vụ test' },
        createdBy: household.accountId,
      },
    });
    const inputEvent = await prisma.eventLog.create({
      data: {
        id: uuidv7(),
        householdId: household.householdId,
        unitId: unit.unitId,
        siteId: unit.siteId,
        eventType: 'PESTICIDE_APPLICATION',
        occurredAt: new Date(SAFETY_NOW.getTime() - 10 * DAY_MS),
        source: 'MANUAL',
        payload: {
          productKey: cropProductKey,
          outputType: 'PRODUCE',
          appliedAt: '2026-12-01',
        },
        createdBy: household.accountId,
      },
    });
    await prisma.safetyCheck.create({
      data: {
        id: uuidv7(),
        householdId: household.householdId,
        unitId: unit.unitId,
        siteId: unit.siteId,
        checkType: 'PRE_ACTION',
        actionType: 'PESTICIDE_APPLICATION',
        verdict: 'A',
        dataCompleteness: 100,
        reasonCodes: ['WITHHOLD_RULE_APPLIED'],
        details: { withholdDays: 0, outputType: 'PRODUCE' },
        inputSnapshot: { productKey: cropProductKey },
        evidenceRefs: [
          { type: 'PRODUCT', productKey: cropProductKey, version: 1 },
        ],
        rulePackVersion: 'safety-rules.mvp1',
        policyVersion: 'safety.mvp1.1',
        productKey: cropProductKey,
        productVersion: 1,
        sourceEventId: inputEvent.id,
        createdBy: household.accountId,
      },
    });
    expect(plantingEvent.id).toBeTruthy();

    const okResponse = await postCheck(household, {
      checkType: 'STANDARDS',
      unitId: unit.unitId,
      criteriaKey,
      criteriaVersion: 1,
    });
    expect(okResponse.statusCode).toBe(201);
    const ok = okResponse.json();
    expect(ok.verdict).toBe('A');
    expect(ok.criteriaKey).toBe(criteriaKey);
    expect(ok.criteriaVersion).toBe(1);
    expect(ok.dataCompleteness).toBe(100);
    expect(ok.reasonCodes).toContain('STANDARDS_ALL_PASSED');
    expect(ok.disclaimer).toContain('tham khảo, không phải chứng nhận');
    expect(
      ok.checklist.every((item: { status: string }) => item.status === 'Đạt'),
    ).toBe(true);
    expect(ok.evidenceRefs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'EVENT_LOG', id: plantingEvent.id }),
        expect.objectContaining({ type: 'EVENT_LOG', id: inputEvent.id }),
      ]),
    );

    const unapprovedCriteria = await postCheck(household, {
      checkType: 'STANDARDS',
      unitId: unit.unitId,
      criteriaKey,
      criteriaVersion: 2,
    });
    expect(unapprovedCriteria.statusCode).toBe(201);
    expect(unapprovedCriteria.json().verdict).toBe('B');
    expect(unapprovedCriteria.json().criteriaKey).toBe(criteriaKey);
    expect(unapprovedCriteria.json().criteriaVersion).toBe(2);
    expect(unapprovedCriteria.json().reasonCodes).toContain(
      'CRITERIA_NOT_APPROVED',
    );
    expect(unapprovedCriteria.json().checklist).toEqual([]);
    // The run without criteria does not hide the last real checklist.
    expect(
      await app
        .get(SafetyDecisionService)
        .getLatestStandards(household.householdId, [unit.unitId]),
    ).toEqual([
      expect.objectContaining({
        unitId: unit.unitId,
        passed: ok.checklist.length,
        total: ok.checklist.length,
      }),
    ]);
    expect(unapprovedCriteria.json().disclaimer).toContain(
      'tham khảo, không phải chứng nhận',
    );
  });

  it('isolates households for checks/status/windows/advisory', async () => {
    const householdA = await registerHousehold('iso-a');
    const householdB = await registerHousehold('iso-b');
    const unitA = await createUnit(householdA);
    const unitB = await createUnit(householdB);

    await prisma.safetyWindow.create({
      data: {
        id: uuidv7(),
        householdId: householdA.householdId,
        unitId: unitA.unitId,
        sourceEventId: uuidv7(),
        outputType: 'PRODUCE',
        productKey: cropProductKey,
        productVersion: 1,
        withholdDays: 6,
        appliedAt: SAFETY_NOW,
        safeFrom: new Date(SAFETY_NOW.getTime() + 5 * DAY_MS),
        status: 'ACTIVE',
        policyVersion: 'safety.mvp1.1',
      },
    });

    const statusCross = await app.inject({
      method: 'GET',
      url: `/api/v1/safety/status?unitId=${unitA.unitId}&outputType=PRODUCE`,
      headers: householdB.headers,
    });
    expect(statusCross.statusCode).toBe(404);

    const windowsCross = await app.inject({
      method: 'GET',
      url: `/api/v1/safety/windows?unitId=${unitA.unitId}`,
      headers: householdB.headers,
    });
    expect(windowsCross.statusCode).toBe(404);

    const checkCross = await postCheck(householdB, {
      checkType: 'PRE_ACTION',
      unitId: unitA.unitId,
      productKey: cropProductKey,
      productVersion: 1,
      outputType: 'PRODUCE',
      appliedAt: '2026-12-15',
    });
    expect(checkCross.statusCode).toBe(404);

    const standardsCross = await postCheck(householdB, {
      checkType: 'STANDARDS',
      unitId: unitA.unitId,
      criteriaKey,
      criteriaVersion: 1,
    });
    expect(standardsCross.statusCode).toBe(404);

    const ownWindows = await app.inject({
      method: 'GET',
      url: '/api/v1/safety/windows',
      headers: householdB.headers,
    });
    expect(ownWindows.statusCode).toBe(200);
    expect(ownWindows.json()).toEqual([]);

    const ownStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/safety/status',
      headers: householdB.headers,
    });
    expect(ownStatus.statusCode).toBe(200);
    expect(ownStatus.json().verdict).toBe('B');
    expect(ownStatus.json().reasonCodes).toContain('NO_SAFETY_DATA');

    const ownStatusUnitB = await app.inject({
      method: 'GET',
      url: `/api/v1/safety/status?unitId=${unitB.unitId}&outputType=PRODUCE`,
      headers: householdB.headers,
    });
    expect(ownStatusUnitB.statusCode).toBe(200);
    expect(ownStatusUnitB.json().windows).toEqual([]);

    const advisoryCross = await app.inject({
      method: 'POST',
      url: '/api/v1/advisory/questions',
      headers: householdB.headers,
      payload: {
        question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
        unitId: unitA.unitId,
      },
    });
    expect(advisoryCross.statusCode).toBe(404);
  });

  it('completes a PRE_ACTION safety task atomically through Capture confirm and replays idempotently', async () => {
    const household = await registerHousehold('task-preaction');
    const unit = await createUnit(household);
    const task = await createCareTask(household, unit, 'fertilize');
    const draft = await createApplicationDraft(
      household,
      unit,
      `Hôm qua phun ${cropProductName} cho dưa leo`,
      { careTaskId: task.id },
    );

    const key = `capture-task-${uuidv7()}`;
    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${draft.sessionId}/confirm`,
      headers: household.headers,
      payload: { draftVersion: draft.draftVersion, idempotencyKey: key },
    });
    expect(first.statusCode).toBe(201);
    const commitId = first.json().id as string;

    const completed = await prisma.careTask.findUniqueOrThrow({
      where: { id: task.id },
    });
    expect(completed.status).toBe('DONE');
    expect(completed.completedAt).not.toBeNull();
    expect(completed.version).toBe(2);
    const events = await prisma.eventLog.findMany({
      where: { householdId: household.householdId },
    });
    expect(events).toHaveLength(1);
    expect(completed.completedEventId).toBe(events[0]?.id);
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(1);
    expect(
      await prisma.safetyCheck.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(1);

    const replay = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${draft.sessionId}/confirm`,
      headers: household.headers,
      payload: { draftVersion: draft.draftVersion, idempotencyKey: key },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json().id).toBe(commitId);
    expect(
      await prisma.eventLog.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(1);
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(1);
    const afterReplay = await prisma.careTask.findUniqueOrThrow({
      where: { id: task.id },
    });
    expect(afterReplay.version).toBe(2);
    expect(afterReplay.completedEventId).toBe(events[0]?.id);

    const generic = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${task.id}/complete`,
      headers: household.headers,
      payload: { idempotencyKey: `generic-${uuidv7()}` },
    });
    expect(generic.statusCode).toBe(409);
    expect(generic.json()).toMatchObject({
      code: 'CARE_TASK_SAFETY_REQUIRED',
      details: {
        careTaskId: task.id,
        action: 'OPEN_SAFETY_FLOW',
        deepLink: `/farm?taskId=${task.id}`,
      },
    });
  });

  it('rejects completing a PRE_HARVEST task through Capture confirm without committing', async () => {
    const household = await registerHousehold('task-harvest-capture');
    const unit = await createUnit(household);
    const harvest = await createCareTask(household, unit, 'harvest');
    const draft = await createApplicationDraft(
      household,
      unit,
      `Hôm qua phun ${cropProductName} cho dưa leo`,
      { careTaskId: harvest.id },
    );

    const rejected = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${draft.sessionId}/confirm`,
      headers: household.headers,
      payload: {
        draftVersion: draft.draftVersion,
        idempotencyKey: `harvest-capture-${uuidv7()}`,
      },
    });
    expect(rejected.statusCode).toBe(409);
    expect(rejected.json()).toMatchObject({
      code: 'CARE_TASK_FLOW_MISMATCH',
      details: {
        careTaskId: harvest.id,
        taskType: 'harvest',
      },
    });
    expect(
      (await prisma.careTask.findUniqueOrThrow({ where: { id: harvest.id } }))
        .status,
    ).toBe('PENDING');
    expect(
      await prisma.eventLog.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);
    expect(
      await prisma.captureCommit.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);
  });
  it('rejects Capture careTaskId across households, skipped tasks and verdict C without committing', async () => {
    const householdA = await registerHousehold('task-owner-a');
    const householdB = await registerHousehold('task-owner-b');
    const unitA = await createUnit(householdA);
    const unitB = await createUnit(householdB);
    const taskA = await createCareTask(householdA, unitA, 'spray');

    const crossDraft = await createApplicationDraft(
      householdB,
      unitB,
      `Hôm qua phun ${cropProductName} cho dưa leo`,
      { careTaskId: taskA.id },
    );
    const cross = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${crossDraft.sessionId}/confirm`,
      headers: householdB.headers,
      payload: {
        draftVersion: crossDraft.draftVersion,
        idempotencyKey: `cross-${uuidv7()}`,
      },
    });
    expect(cross.statusCode).toBe(404);
    expect(cross.json().code).toBe('CARE_TASK_NOT_FOUND');
    expect(
      (await prisma.careTask.findUniqueOrThrow({ where: { id: taskA.id } }))
        .status,
    ).toBe('PENDING');
    expect(
      await prisma.eventLog.count({
        where: { householdId: householdB.householdId },
      }),
    ).toBe(0);

    const skippedTask = await createCareTask(householdB, unitB, 'spray', {
      status: 'SKIPPED',
    });
    const skippedDraft = await createApplicationDraft(
      householdB,
      unitB,
      `Hôm qua phun ${cropProductName} cho dưa leo`,
      { careTaskId: skippedTask.id },
    );
    const skipped = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${skippedDraft.sessionId}/confirm`,
      headers: householdB.headers,
      payload: {
        draftVersion: skippedDraft.draftVersion,
        idempotencyKey: `skipped-${uuidv7()}`,
      },
    });
    expect(skipped.statusCode).toBe(409);
    expect(skipped.json().code).toBe('CARE_TASK_NOT_COMPLETABLE');
    expect(
      (
        await prisma.careTask.findUniqueOrThrow({
          where: { id: skippedTask.id },
        })
      ).status,
    ).toBe('SKIPPED');

    const contraTask = await createCareTask(householdB, unitB, 'spray');
    const contraDraft = await createApplicationDraft(
      householdB,
      unitB,
      `Hôm qua phun ${cropProductName} cho dưa leo`,
      { careTaskId: contraTask.id, outputType: 'EGG' },
    );
    const contra = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${contraDraft.sessionId}/confirm`,
      headers: householdB.headers,
      payload: {
        draftVersion: contraDraft.draftVersion,
        idempotencyKey: `contra-${uuidv7()}`,
      },
    });
    expect(contra.statusCode).toBe(422);
    expect(contra.json().code).toBe('SAFETY_CONTRAINDICATED');
    expect(
      (
        await prisma.careTask.findUniqueOrThrow({
          where: { id: contraTask.id },
        })
      ).status,
    ).toBe('PENDING');
    expect(
      await prisma.eventLog.count({
        where: { householdId: householdB.householdId },
      }),
    ).toBe(0);
    expect(
      await prisma.safetyWindow.count({
        where: { householdId: householdB.householdId },
      }),
    ).toBe(0);
  });

  it('blocks PRE_HARVEST task completion until safety check passes, then completes idempotently', async () => {
    const household = await registerHousehold('task-harvest');
    const unit = await createUnit(household);
    const harvest = await createCareTask(household, unit, 'harvest');

    const blocked = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${harvest.id}/complete`,
      headers: household.headers,
      payload: { idempotencyKey: `harvest-block-${uuidv7()}` },
    });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json()).toMatchObject({
      code: 'CARE_TASK_SAFETY_CHECK_FAILED',
      details: {
        careTaskId: harvest.id,
        action: 'OPEN_SAFETY_FLOW',
        deepLink: `/farm?taskId=${harvest.id}`,
        verdict: 'B',
      },
    });
    expect(
      (await prisma.careTask.findUniqueOrThrow({ where: { id: harvest.id } }))
        .status,
    ).toBe('PENDING');
    expect(
      await prisma.eventLog.count({
        where: { householdId: household.householdId },
      }),
    ).toBe(0);

    const safeHousehold = await registerHousehold('task-harvest-safe');
    const safeUnit = await createUnit(safeHousehold);
    const draft = await createApplicationDraft(
      safeHousehold,
      safeUnit,
      `Hôm qua phun ${cropProductName} cho dưa leo`,
      { appliedAt: '2026-12-10' },
    );
    const capture = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${draft.sessionId}/confirm`,
      headers: safeHousehold.headers,
      payload: {
        draftVersion: draft.draftVersion,
        idempotencyKey: `safe-capture-${uuidv7()}`,
      },
    });
    expect(capture.statusCode).toBe(201);
    const safeHarvest = await createCareTask(
      safeHousehold,
      safeUnit,
      'harvest',
    );

    const key = `harvest-${uuidv7()}`;
    const completed = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${safeHarvest.id}/complete`,
      headers: safeHousehold.headers,
      payload: { idempotencyKey: key },
    });
    expect(completed.statusCode).toBe(200);
    expect(completed.json()).toMatchObject({
      replayed: false,
      task: { id: safeHarvest.id, status: 'DONE', safetyRequired: true },
    });
    const eventsAfter = await prisma.eventLog.findMany({
      where: { householdId: safeHousehold.householdId },
    });
    expect(eventsAfter).toHaveLength(2);
    const done = await prisma.careTask.findUniqueOrThrow({
      where: { id: safeHarvest.id },
    });
    expect(done.status).toBe('DONE');
    expect(done.completedEventId).toBeTruthy();

    const replay = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${safeHarvest.id}/complete`,
      headers: safeHousehold.headers,
      payload: { idempotencyKey: key },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      replayed: true,
      task: { id: safeHarvest.id, status: 'DONE' },
    });
    expect(
      await prisma.eventLog.count({
        where: { householdId: safeHousehold.householdId },
      }),
    ).toBe(2);

    const cross = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${safeHarvest.id}/complete`,
      headers: household.headers,
      payload: { idempotencyKey: `cross-harvest-${uuidv7()}` },
    });
    expect(cross.statusCode).toBe(404);
  });

  it('evaluates AQUA output withhold and uses the domain-specific standards checklist', async () => {
    const household = await registerHousehold('domains');
    const aquaUnit = await createUnit(household, {
      speciesId: 'AQUA_TILAPIA',
      speciesLabel: 'Cá rô phi',
      domain: 'AQUA',
    });
    const aquaProduct = await prisma.product.create({
      data: {
        id: uuidv7(),
        productKey: `TEST_AQUA_${runId}`,
        version: 1,
        name: 'FixtureAqua',
        activeIngredient: 'Test aquatic',
        sources: [{ title: 'Fixture aquatic' }],
        status: 'APPROVED',
        targetUses: {
          create: [
            {
              id: uuidv7(),
              speciesId: 'AQUA_TILAPIA',
              targetLabel: 'Cá rô phi',
              outputType: 'AQUA',
              withholdDays: 21,
              contraindicated: false,
            },
          ],
        },
      },
    });
    createdProductIds.push(aquaProduct.id);

    const aquaCheck = await postCheck(household, {
      checkType: 'PRE_ACTION',
      unitId: aquaUnit.unitId,
      productKey: aquaProduct.productKey,
      productVersion: 1,
      outputType: 'AQUA',
      appliedAt: '2026-12-15',
    });
    expect(aquaCheck.statusCode).toBe(201);
    expect(aquaCheck.json()).toMatchObject({
      verdict: 'A',
      withholdDays: 21,
      dataCompleteness: 100,
      outputType: 'AQUA',
    });

    const criteria = await prisma.standardsCriteria.create({
      data: {
        id: uuidv7(),
        key: 'VIETGAP_AQUA_INTERNAL',
        version: 1,
        title: `Checklist thủy sản test ${runId}`,
        description: 'Tiêu chí kiểm thử theo lĩnh vực thủy sản.',
        requires: [
          {
            key: 'PRODUCTION_SITE',
            title: 'Có hồ sơ khu vực sản xuất',
            description: 'Đơn vị sản xuất gắn với khu vực.',
            ruleType: 'SITE_RECORD',
          },
        ],
        sources: [{ title: 'Fixture criteria' }],
        status: 'APPROVED',
      },
    });
    createdCriteriaIds.push(criteria.id);

    const standards = await postCheck(household, {
      checkType: 'STANDARDS',
      unitId: aquaUnit.unitId,
    });
    expect(standards.statusCode).toBe(201);
    expect(standards.json().criteriaKey).toBe('VIETGAP_AQUA_INTERNAL');
    expect(standards.json().checklist[0]).toMatchObject({
      key: 'PRODUCTION_SITE',
      status: 'Đạt',
    });
  });
});
