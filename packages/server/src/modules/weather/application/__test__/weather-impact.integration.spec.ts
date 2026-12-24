import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { CLOCK, type Clock } from '../../../../shared/clock/clock.js';
import { configureApp } from '../../../../shared/config/configure-app.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { dateStringToUtcDate } from '../../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../../access-household/application/household.service.js';
import { ACCESS_REPOSITORY } from '../../../access-household/domain/household.js';
import { PrismaAccessRepository } from '../../../access-household/infrastructure/prisma-access.repository.js';
import { CareController } from '../../../care-planning/api/care.controller.js';
import { CarePlanningService } from '../../../care-planning/application/care-planning.service.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import { WeatherController } from '../../api/weather.controller.js';
import { WEATHER_REPOSITORY } from '../../domain/weather.repository.js';
import { WEATHER_PROVIDER } from '../../domain/weather-provider.port.js';
import { PrismaWeatherRepository } from '../../infrastructure/prisma-weather.repository.js';
import { WeatherService } from '../weather.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

const FAKE_NOW = new Date('2026-12-18T03:00:00.000Z'); // 10:00 VN
const REAL_NOW = new Date();
const WINDOW_START = new Date(
  Math.min(REAL_NOW.getTime(), FAKE_NOW.getTime()) - 3_600_000,
);
const WINDOW_END = new Date(
  Math.max(REAL_NOW.getTime(), FAKE_NOW.getTime()) + 6 * 3_600_000,
);

describeDb('Weather impact API + care suggestions integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let app: NestFastifyApplication;
  let run = '';
  let provinceCode = '';
  let communeCode = '';
  const accountIds: string[] = [];
  const householdIds: string[] = [];
  const snapshotIds: string[] = [];
  const alertIds: string[] = [];

  function headers(householdId: string, accountId: string) {
    return {
      'x-test-household': householdId,
      'x-test-account': accountId,
    };
  }

  async function createHousehold(displayName: string) {
    const accountId = uuidv7();
    const householdId = uuidv7();
    accountIds.push(accountId);
    householdIds.push(householdId);
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `weather-impact-${run}-${accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName,
        provinceCode,
        communeCode,
        status: 'ACTIVE',
      },
    });
    const farmId = uuidv7();
    await prisma.farm.create({
      data: {
        id: farmId,
        householdId,
        displayName: `Vườn ${displayName}`,
        provinceCode,
        communeCode,
        type: 'GARDEN',
        status: 'ACTIVE',
        isDefault: true,
      },
    });
    const siteId = uuidv7();
    await prisma.site.create({
      data: {
        id: siteId,
        farmId,
        type: 'LUONG',
        name: `Luống ${displayName}`,
        status: 'ACTIVE',
      },
    });
    return { accountId, householdId, farmId, siteId };
  }

  async function createUnit(
    siteId: string,
    input: {
      domain: 'CROP' | 'LIVESTOCK' | 'AQUA';
      speciesId: string | null;
      speciesLabel: string;
      status?: 'ACTIVE' | 'HARVESTED' | 'CLOSED';
      startDate?: Date;
    },
  ) {
    const id = uuidv7();
    await prisma.productionUnit.create({
      data: {
        id,
        siteId,
        domain: input.domain,
        speciesId: input.speciesId,
        speciesLabel: input.speciesLabel,
        catalogStatus: input.speciesId ? 'VERIFIED' : 'UNVERIFIED',
        startDate: input.startDate ?? new Date('2026-12-01T00:00:00.000Z'),
        status: input.status ?? 'ACTIVE',
      },
    });
    return id;
  }

  async function createCarePlan(
    householdId: string,
    unitId: string,
    tasks: Array<{
      title: string;
      taskType: string;
      safetyRequired?: boolean;
      status?: 'PENDING' | 'OVERDUE' | 'DONE';
      dueDate?: string;
    }>,
  ) {
    const planId = uuidv7();
    await prisma.carePlan.create({
      data: {
        id: planId,
        householdId,
        unitId,
        templateId: uuidv7(),
        templateVersion: 1,
        status: 'ACTIVE',
        startDate: dateStringToUtcDate('2026-12-18'),
        contextSnapshot: {},
      },
    });
    const taskIds: string[] = [];
    for (const task of tasks) {
      const id = uuidv7();
      taskIds.push(id);
      await prisma.careTask.create({
        data: {
          id,
          planId,
          unitId,
          title: task.title,
          taskType: task.taskType,
          dueDate: dateStringToUtcDate(task.dueDate ?? '2026-12-18'),
          dueTime: '07:00',
          status: task.status ?? 'PENDING',
          safetyRequired: task.safetyRequired ?? false,
          version: 1,
        },
      });
    }
    return { planId, taskIds };
  }

  beforeAll(async () => {
    run = Math.random().toString(36).slice(2, 6).toUpperCase();
    raw = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await raw.$connect();
    prisma = raw as unknown as PrismaService;
    const clock: Clock = { now: () => FAKE_NOW };
    const moduleRef = await Test.createTestingModule({
      controllers: [WeatherController, CareController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: new ConfigService({ WEATHER_REFRESH_MINUTES: 60 }),
        },
        { provide: CLOCK, useValue: clock },
        { provide: WEATHER_REPOSITORY, useClass: PrismaWeatherRepository },
        {
          provide: WEATHER_PROVIDER,
          useValue: { fetchForecast: vi.fn() },
        },
        {
          provide: ReferenceCatalogService,
          useValue: { getLocationCoordinates: vi.fn() },
        },
        { provide: ACCESS_REPOSITORY, useClass: PrismaAccessRepository },
        OutboxService,
        HouseholdService,
        WeatherService,
        CarePlanningService,
        { provide: JwtService, useValue: { verifyAsync: vi.fn() } },
        { provide: Reflector, useValue: new Reflector() },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    configureApp(app);
    const fastify = app.getHttpAdapter().getInstance();
    fastify.addHook('onRequest', async (req) => {
      const householdId = req.headers['x-test-household'];
      const accountId = req.headers['x-test-account'];
      if (typeof householdId === 'string' && typeof accountId === 'string') {
        Object.assign(req, {
          user: {
            accountId,
            householdId,
            role: 'USER',
            sessionId: uuidv7(),
          },
        });
      }
    });
    await app.init();
    await fastify.ready();
  });

  afterAll(async () => {
    await app.close();
    await raw.$disconnect();
  });

  beforeEach(async () => {
    provinceCode = `W${run}`;
    communeCode = `C${run}`;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (householdIds.length === 0) return;
    await prisma.careTask.deleteMany({
      where: { plan: { householdId: { in: householdIds } } },
    });
    await prisma.carePlan.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.productionUnit.deleteMany({
      where: { site: { farm: { householdId: { in: householdIds } } } },
    });
    await prisma.site.deleteMany({
      where: { farm: { householdId: { in: householdIds } } },
    });
    await prisma.farm.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    if (snapshotIds.length > 0) {
      await prisma.weatherSnapshot.deleteMany({
        where: { id: { in: snapshotIds } },
      });
    }
    if (alertIds.length > 0) {
      await prisma.weatherAlert.deleteMany({
        where: { id: { in: alertIds } },
      });
    }
    await prisma.household.deleteMany({
      where: { id: { in: householdIds } },
    });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    householdIds.length = 0;
    accountIds.length = 0;
    snapshotIds.length = 0;
    alertIds.length = 0;
  });

  async function seedWeather() {
    const snapshotId = uuidv7();
    snapshotIds.push(snapshotId);
    await prisma.weatherSnapshot.create({
      data: {
        id: snapshotId,
        provinceCode,
        communeCode,
        observedAt: WINDOW_START,
        validFrom: WINDOW_START,
        validUntil: WINDOW_END,
        current: {
          temperature_2m: 24,
          relative_humidity_2m: 78,
          precipitation: 0,
          wind_speed_10m: 5,
        },
        hourly: [],
        daily: [],
        source: 'test-weather-impact',
        fetchedAt: WINDOW_START,
      },
    });
    const alertId = uuidv7();
    alertIds.push(alertId);
    await prisma.weatherAlert.create({
      data: {
        id: alertId,
        provinceCodes: [provinceCode],
        communeCodes: [communeCode],
        type: 'HEAVY_RAIN',
        severity: 'WARNING',
        title: 'Mưa lớn thử nghiệm',
        message: 'Mưa lớn khu vực thử nghiệm.',
        validFrom: WINDOW_START,
        validTo: WINDOW_END,
        source: 'test-weather-impact',
        externalAlertId: `impact-${run}`,
        status: 'ACTIVE',
      },
    });
    return { snapshotId, alertId };
  }

  it('returns versioned impacts scoped to each household active units only', async () => {
    await seedWeather();
    const a = await createHousehold('Hộ A');
    const b = await createHousehold('Hộ B');
    const c = await createHousehold('Hộ C không đơn vị');
    const unitA = await createUnit(a.siteId, {
      domain: 'CROP',
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
      startDate: new Date('2026-12-15T00:00:00.000Z'),
    });
    const unitMissing = await createUnit(a.siteId, {
      domain: 'CROP',
      speciesId: null,
      speciesLabel: 'Chưa rõ loài',
    });
    const unitInactive = await createUnit(a.siteId, {
      domain: 'CROP',
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
      status: 'HARVESTED',
    });
    const unitB = await createUnit(b.siteId, {
      domain: 'LIVESTOCK',
      speciesId: null,
      speciesLabel: 'Gà',
    });

    const resA = await app.inject({
      method: 'GET',
      url: '/api/v1/weather/current',
      headers: headers(a.householdId, a.accountId),
    });
    expect(resA.statusCode).toBe(200);
    const bodyA = resA.json();
    expect(bodyA).toMatchObject({
      available: true,
      location: { provinceCode, communeCode },
      policyVersion: 'weather-impact.v1',
      stale: false,
    });
    expect(bodyA.alerts.map((alert: { title: string }) => alert.title)).toEqual(
      ['Mưa lớn thử nghiệm'],
    );
    expect(bodyA.affectedUnitIds).toEqual(
      expect.arrayContaining([unitA, unitMissing]),
    );
    expect(bodyA.affectedUnitIds).toHaveLength(2);
    expect(bodyA.affectedUnitIds).not.toContain(unitInactive);
    expect(bodyA.affectedUnitIds).not.toContain(unitB);
    expect(
      bodyA.impacts.find(
        (impact: { unitId: string | null }) => impact.unitId === null,
      ),
    ).toMatchObject({
      code: 'HEAVY_RAIN.GENERIC',
      severity: 'WARNING',
      policyVersion: 'weather-impact.v1',
    });
    expect(
      bodyA.impacts.find(
        (impact: { unitId: string | null }) => impact.unitId === unitA,
      ),
    ).toMatchObject({
      code: 'HEAVY_RAIN.CROP.LEAFY',
      severity: 'WARNING',
      speciesLabel: 'Cải ngọt',
      policyVersion: 'weather-impact.v1',
      recommendation: expect.stringMatching(/Che phủ luống/),
    });
    expect(
      bodyA.impacts.find(
        (impact: { unitId: string | null }) => impact.unitId === unitMissing,
      ),
    ).toMatchObject({
      code: 'HEAVY_RAIN.CROP.GENERIC',
      missingData: ['speciesId'],
    });
    expect(bodyA.missingData).toEqual([
      { unitId: unitMissing, fields: ['speciesId'] },
    ]);

    const resB = await app.inject({
      method: 'GET',
      url: '/api/v1/weather/current',
      headers: headers(b.householdId, b.accountId),
    });
    expect(resB.statusCode).toBe(200);
    const bodyB = resB.json();
    expect(bodyB.affectedUnitIds).toEqual([unitB]);
    expect(
      bodyB.impacts.every(
        (impact: { unitId: string | null }) =>
          impact.unitId === null || impact.unitId === unitB,
      ),
    ).toBe(true);
    expect(
      bodyB.impacts.some(
        (impact: { unitId: string | null }) => impact.unitId === unitA,
      ),
    ).toBe(false);
    expect(
      bodyB.impacts.find(
        (impact: { unitId: string | null }) => impact.unitId === unitB,
      ),
    ).toMatchObject({
      code: 'HEAVY_RAIN.LIVESTOCK',
      action: 'PROTECT_ANIMALS',
    });

    const resC = await app.inject({
      method: 'GET',
      url: '/api/v1/weather/current',
      headers: headers(c.householdId, c.accountId),
    });
    expect(resC.statusCode).toBe(200);
    const bodyC = resC.json();
    expect(bodyC.affectedUnitIds).toEqual([]);
    expect(
      bodyC.impacts.some(
        (impact: { code: string }) => impact.code === 'HEAVY_RAIN.GENERIC',
      ),
    ).toBe(true);
  });

  it('proposes care adjustments without mutating tasks/plans and keeps /care/today shape', async () => {
    await seedWeather();
    const a = await createHousehold('Hộ A');
    const b = await createHousehold('Hộ B');
    const unitA = await createUnit(a.siteId, {
      domain: 'CROP',
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
    });
    const unitMissing = await createUnit(a.siteId, {
      domain: 'CROP',
      speciesId: null,
      speciesLabel: 'Chưa rõ loài',
    });
    const unitB = await createUnit(b.siteId, {
      domain: 'CROP',
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
    });
    const careA = await createCarePlan(a.householdId, unitA, [
      { title: 'Tưới nước buổi sáng', taskType: 'watering' },
      {
        title: 'Bón phân đợt 1',
        taskType: 'fertilize',
        safetyRequired: true,
      },
      { title: 'Việc đã xong', taskType: 'watering', status: 'DONE' },
    ]);
    const [waterTaskId, fertilizeTaskId] = careA.taskIds;
    if (!waterTaskId || !fertilizeTaskId) {
      throw new Error('missing care tasks');
    }
    const careMissing = await createCarePlan(a.householdId, unitMissing, [
      { title: 'Kiểm tra luống chưa rõ loài', taskType: 'check' },
    ]);
    const careB = await createCarePlan(b.householdId, unitB, [
      { title: 'Tưới nước hộ B', taskType: 'watering' },
    ]);

    const tasksBefore = await prisma.careTask.findMany({
      where: { plan: { householdId: a.householdId } },
      orderBy: { id: 'asc' },
    });
    const plansBefore = await prisma.carePlan.findMany({
      where: { householdId: a.householdId },
      orderBy: { id: 'asc' },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/care/suggestions',
      headers: headers(a.householdId, a.accountId),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      policyVersion: 'weather-impact.v1',
      timezone: 'Asia/Ho_Chi_Minh',
      date: '2026-12-18',
      proposalOnly: true,
    });
    expect(body.affectedUnitIds).toEqual(
      expect.arrayContaining([unitA, unitMissing]),
    );
    expect(
      body.suggestions.find(
        (item: { taskId: string }) => item.taskId === waterTaskId,
      ),
    ).toMatchObject({
      action: 'SKIP',
      impactCode: 'HEAVY_RAIN.CROP.LEAFY',
      impactSeverity: 'WARNING',
      signal: 'HEAVY_RAIN',
      policyVersion: 'weather-impact.v1',
      proposalOnly: true,
      description: expect.any(String),
      recommendation: expect.any(String),
    });
    expect(
      body.suggestions.find(
        (item: { taskId: string }) => item.taskId === fertilizeTaskId,
      ),
    ).toMatchObject({
      action: 'DELAY',
      impactCode: 'HEAVY_RAIN.CROP.LEAFY',
      proposalOnly: true,
    });
    expect(
      body.suggestions.find(
        (item: { taskId: string }) => item.taskId === careMissing.taskIds[0],
      ),
    ).toMatchObject({
      action: 'ADJUST_CONTENT',
      impactCode: 'HEAVY_RAIN.CROP.GENERIC',
    });
    expect(
      body.suggestions.some(
        (item: { taskId: string }) =>
          item.taskId === careB.taskIds[0] || item.taskId === careA.taskIds[2],
      ),
    ).toBe(false);

    const tasksAfter = await prisma.careTask.findMany({
      where: { plan: { householdId: a.householdId } },
      orderBy: { id: 'asc' },
    });
    const plansAfter = await prisma.carePlan.findMany({
      where: { householdId: a.householdId },
      orderBy: { id: 'asc' },
    });
    expect(tasksAfter).toEqual(tasksBefore);
    expect(plansAfter).toEqual(plansBefore);

    const today = await app.inject({
      method: 'GET',
      url: '/api/v1/care/today',
      headers: headers(a.householdId, a.accountId),
    });
    expect(today.statusCode).toBe(200);
    const todayBody = today.json();
    expect(Object.keys(todayBody).sort()).toEqual([
      'date',
      'overdue',
      'timezone',
      'today',
      'tomorrow',
    ]);
    expect(
      todayBody.today.find(
        (task: { id: string }) => task.id === fertilizeTaskId,
      ),
    ).toMatchObject({
      status: 'PENDING',
      safetyRequired: true,
      version: 1,
    });
    expect(
      todayBody.today.some((task: { id: string }) => task.id === waterTaskId),
    ).toBe(true);
  });
});
