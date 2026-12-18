import { ConfigService } from '@nestjs/config';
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
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { OutboxDispatcher } from '../../../../shared/outbox/outbox.dispatcher.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { OutboxHandlers } from '../../../../shared/outbox/outbox-handlers.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { uuidv7 } from '../../../../shared/utils/uuid-v7.js';
import { HouseholdService } from '../../../access-household/application/household.service.js';
import { ACCESS_REPOSITORY } from '../../../access-household/domain/household.js';
import { PrismaAccessRepository } from '../../../access-household/infrastructure/prisma-access.repository.js';
import { INTENT_EXTRACTION_PORT } from '../../../ai-gateway/domain/ai.tokens.js';
import { CaptureController } from '../../../capture/api/capture.controller.js';
import { CaptureService } from '../../../capture/application/capture.service.js';
import { CAPTURE_REPOSITORY } from '../../../capture/domain/capture.repository.js';
import { PrismaCaptureRepository } from '../../../capture/infrastructure/prisma-capture.repository.js';
import { DIAGNOSIS_HEALTH_READ_PORT } from '../../../diagnosis/domain/diagnosis-health.port.js';
import { PrismaDiagnosisHealthReader } from '../../../diagnosis/infrastructure/prisma-diagnosis-health.reader.js';
import { FarmRecordsService } from '../../../farm-records/application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../../../farm-records/infrastructure/prisma-farm-records.repository.js';
import { ProductCatalogService } from '../../../knowledge/application/product-catalog.service.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import { KNOWLEDGE_REPOSITORY } from '../../../knowledge/domain/knowledge.repository.js';
import { PrismaKnowledgeRepository } from '../../../knowledge/infrastructure/prisma-knowledge.repository.js';
import { NotificationsConsumer } from '../../../notifications/application/notifications.consumer.js';
import { NotificationsService } from '../../../notifications/application/notifications.service.js';
import { NOTIFICATION_REPOSITORY } from '../../../notifications/domain/notification.repository.js';
import { PrismaNotificationRepository } from '../../../notifications/infrastructure/prisma-notification.repository.js';
import { SafetyDecisionService } from '../../../safety-decision/application/safety-decision.service.js';
import { SAFETY_REPOSITORY } from '../../../safety-decision/domain/safety.repository.js';
import { PrismaSafetyRepository } from '../../../safety-decision/infrastructure/prisma-safety.repository.js';
import { CareController } from '../../api/care.controller.js';
import { SEED_CARE_TEMPLATE_IDS } from '../../domain/care-template-seed.js';
import { CarePlanningAdapter } from '../../infrastructure/care-planning.adapter.js';
import { CarePlanningService } from '../care-planning.service.js';
import { CareReminderScheduler } from '../care-reminder.scheduler.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

const DEFAULT_NOW = new Date('2026-12-18T03:00:00.000Z'); // 10:00 VN

describeDb('CarePlanning + reminders integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let app: NestFastifyApplication;
  let config: ConfigService;
  let outbox: OutboxService;
  let care: CarePlanningService;
  let careAdapter: CarePlanningAdapter;
  let notifications: NotificationsService;
  let households: HouseholdService;
  let scheduler: CareReminderScheduler;
  let dispatcher: OutboxDispatcher;
  let handlers: OutboxHandlers;
  let extractionCalls: string[] = [];
  const extractorStub = {
    extract: async (text: string) => {
      extractionCalls.push(text);
      return {
        items: /kế hoạch|ke hoach|lịch chăm sóc/i.test(text)
          ? [
              {
                intent: 'request_care_plan',
                slots: {},
                confidence: 0.95,
                rawQuote: text,
              },
            ]
          : [],
        modelVersion: 'stub',
        promptVersion: 'stub',
      };
    },
  };
  let fakeNow: Date;
  let clock: Clock;

  let run = '';
  let provinceA = '';
  let provinceB = '';
  let communeA = '';
  let communeB = '';
  let accountA = '';
  let householdA = '';
  let siteA = '';
  let unitA = '';
  let accountB = '';
  let householdB = '';
  let siteB = '';
  let unitB = '';
  const accountIds: string[] = [];
  const householdIds: string[] = [];

  function headers(householdId = householdA, accountId = accountA) {
    return {
      'x-test-household': householdId,
      'x-test-account': accountId,
    };
  }

  async function createHousehold(
    codeProvince: string,
    codeCommune: string,
    displayName: string,
  ) {
    const accountId = uuidv7();
    const householdId = uuidv7();
    accountIds.push(accountId);
    householdIds.push(householdId);
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `care-${run}-${accountId}@test.local`,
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
        provinceCode: codeProvince,
        communeCode: codeCommune,
        status: 'ACTIVE',
        reminderEnabled: true,
      },
    });
    const farmId = uuidv7();
    await prisma.farm.create({
      data: {
        id: farmId,
        householdId,
        displayName: `Vườn ${displayName}`,
        provinceCode: codeProvince,
        communeCode: codeCommune,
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
    speciesId: string,
    speciesLabel: string,
    startDate: string,
  ) {
    const id = uuidv7();
    await prisma.productionUnit.create({
      data: {
        id,
        siteId,
        domain: 'CROP',
        speciesId,
        speciesLabel,
        catalogStatus: speciesId.startsWith('CROP_')
          ? 'VERIFIED'
          : 'UNVERIFIED',
        startDate,
        areaM2: 10,
        plantCount: 20,
        status: 'ACTIVE',
      },
    });
    return id;
  }

  async function createWeather(
    province: string,
    commune: string,
    now: Date,
    heavyDates: string[],
  ) {
    const daily = [
      ...heavyDates.map((date) => ({
        time: date,
        precipitation_sum: 25,
        temperature_2m_max: 27,
        temperature_2m_min: 20,
      })),
      {
        time: '2026-12-12',
        precipitation_sum: 5,
        temperature_2m_max: 28,
        temperature_2m_min: 21,
      },
    ];
    await prisma.weatherSnapshot.create({
      data: {
        id: uuidv7(),
        provinceCode: province,
        communeCode: commune,
        observedAt: new Date(now.getTime() - 30 * 60_000),
        validFrom: new Date(now.getTime() - 60 * 60_000),
        validUntil: new Date(now.getTime() + 6 * 60 * 60_000),
        current: {
          temperature_2m: 26,
          relative_humidity_2m: 80,
          precipitation: 0,
          wind_speed_10m: 4.2,
        },
        hourly: [],
        daily,
        source: 'test-weather',
        fetchedAt: new Date(now.getTime() - 30 * 60_000),
      },
    });
  }

  async function startCaptureTurn(
    unitId: string,
    text: string,
    householdId = householdA,
    accountId = accountA,
  ) {
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/api/v1/capture/sessions',
      headers: headers(householdId, accountId),
      payload: { unitId, screen: 'home' },
    });
    expect(sessionRes.statusCode).toBe(201);
    const sessionId = sessionRes.json().sessionId as string;
    const turnRes = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/turns`,
      headers: headers(householdId, accountId),
      payload: { text, clientTurnId: `turn-${uuidv7()}` },
    });
    expect(turnRes.statusCode).toBe(201);
    return { sessionId, body: turnRes.json() };
  }

  async function confirmCapture(
    sessionId: string,
    draftVersion: number,
    idempotencyKey: string,
    householdId = householdA,
    accountId = accountA,
  ) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${sessionId}/confirm`,
      headers: headers(householdId, accountId),
      payload: { draftVersion, idempotencyKey },
    });
  }

  async function createCarePlan(
    unitId: string,
    text: string,
    householdId = householdA,
    accountId = accountA,
    keyPrefix = 'care-confirm',
  ) {
    const { sessionId, body } = await startCaptureTurn(
      unitId,
      text,
      householdId,
      accountId,
    );
    expect(body.state).toBe('CONFIRMING');
    expect(body.drafts[0].entityType).toBe('CARE_PLAN');
    const confirmRes = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      `${keyPrefix}-${uuidv7()}`,
      householdId,
      accountId,
    );
    expect(confirmRes.statusCode).toBe(201);
    const commit = confirmRes.json();
    const ref = commit.createdRefs.find(
      (item: { entityType?: string }) => item.entityType === 'CARE_PLAN',
    );
    expect(ref).toBeTruthy();
    const planRes = await app.inject({
      method: 'GET',
      url: `/api/v1/care/plans/${ref.planId}`,
      headers: headers(householdId, accountId),
    });
    expect(planRes.statusCode).toBe(200);
    return {
      sessionId,
      draftBody: body,
      commit,
      plan: planRes.json(),
      planId: ref.planId as string,
    };
  }

  beforeAll(async () => {
    run = Math.random().toString(36).slice(2, 6).toUpperCase();
    raw = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await raw.$connect();
    prisma = raw as unknown as PrismaService;
    outbox = new OutboxService();
    fakeNow = new Date(DEFAULT_NOW.getTime());
    clock = { now: () => fakeNow };
    config = new ConfigService({
      CAPTURE_SESSION_TTL_MINUTES: 60,
      OUTBOX_MAX_ATTEMPTS: 8,
      CARE_REMINDER_ENABLED: false,
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [CareController, CaptureController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: config },
        { provide: CLOCK, useValue: clock },
        { provide: INTENT_EXTRACTION_PORT, useValue: extractorStub },
        { provide: OutboxService, useValue: outbox },
        { provide: ACCESS_REPOSITORY, useClass: PrismaAccessRepository },
        { provide: KNOWLEDGE_REPOSITORY, useClass: PrismaKnowledgeRepository },
        { provide: CAPTURE_REPOSITORY, useClass: PrismaCaptureRepository },
        {
          provide: NOTIFICATION_REPOSITORY,
          useClass: PrismaNotificationRepository,
        },
        HouseholdService,
        ProductCatalogService,
        ReferenceCatalogService,
        FarmRecordsService,
        PrismaFarmRecordsRepository,
        {
          provide: DIAGNOSIS_HEALTH_READ_PORT,
          useClass: PrismaDiagnosisHealthReader,
        },
        CarePlanningService,
        CarePlanningAdapter,
        SafetyDecisionService,
        { provide: SAFETY_REPOSITORY, useClass: PrismaSafetyRepository },
        CaptureService,
        NotificationsService,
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
    care = app.get(CarePlanningService);
    careAdapter = app.get(CarePlanningAdapter);
    notifications = app.get(NotificationsService);
    households = app.get(HouseholdService);
    scheduler = new CareReminderScheduler(prisma, outbox, config, clock);
    handlers = new OutboxHandlers();
    new NotificationsConsumer(
      handlers,
      notifications,
      households,
    ).onModuleInit();
    dispatcher = new OutboxDispatcher(prisma, handlers, config);
    await app.get(ReferenceCatalogService).onModuleInit();
  });

  afterAll(async () => {
    await app.close();
    await raw.$disconnect();
  });

  beforeEach(async () => {
    fakeNow = new Date(DEFAULT_NOW.getTime());
    extractionCalls = [];
    accountIds.length = 0;
    householdIds.length = 0;
    provinceA = `P${run}`;
    communeA = `C${run}1`;
    provinceB = `Q${run}`;
    communeB = `D${run}1`;
    const a = await createHousehold(provinceA, communeA, 'Hộ A');
    accountA = a.accountId;
    householdA = a.householdId;
    siteA = a.siteId;
    const b = await createHousehold(provinceB, communeB, 'Hộ B');
    accountB = b.accountId;
    householdB = b.householdId;
    siteB = b.siteId;
    unitA = await createUnit(
      siteA,
      'CROP_CABBAGE_SWEET',
      'Cải ngọt',
      '2026-12-10T00:00:00.000Z',
    );
    unitB = await createUnit(
      siteB,
      'CROP_CABBAGE_SWEET',
      'Cải ngọt',
      '2026-12-10T00:00:00.000Z',
    );
    await createWeather(provinceA, communeA, fakeNow, ['2026-12-10']);
    await createWeather(provinceB, communeB, fakeNow, ['2026-12-10']);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (householdIds.length === 0) return;
    await prisma.notification.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.outboxEvent.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.careTask.deleteMany({
      where: { plan: { householdId: { in: householdIds } } },
    });
    await prisma.carePlan.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.eventLog.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.captureSession.deleteMany({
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
    await prisma.weatherSnapshot.deleteMany({
      where: {
        provinceCode: { in: [provinceA, provinceB] },
      },
    });
    await prisma.household.deleteMany({
      where: { id: { in: householdIds } },
    });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.careTemplate.deleteMany({
      where: { code: { startsWith: `test.care.${run}` } },
    });
  });

  it('builds a deterministic CARE_PLAN draft and only creates plan/tasks on confirm', async () => {
    const { sessionId, body } = await startCaptureTurn(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    expect(body.state).toBe('CONFIRMING');
    expect(body.drafts).toHaveLength(1);
    const draft = body.drafts[0];
    expect(draft.entityType).toBe('CARE_PLAN');
    expect(draft.payload).toMatchObject({
      intent: 'request_care_plan',
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 1,
      startDate: '2026-12-10',
    });
    expect(draft.payload.contextSnapshot).toMatchObject({
      policyVersion: 'care.mvp1.v1',
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 1,
      startDate: '2026-12-10',
      plantingSkipped: false,
      weather: { available: true, source: 'test-weather' },
    });
    const tasks = draft.payload.tasks as Array<{
      title: string;
      taskType: string;
      dueDate: string;
      dueTime?: string;
      safetyRequired: boolean;
      instructions?: string;
    }>;
    expect(tasks).toHaveLength(10);
    expect(tasks.map((task) => task.dueDate)).toEqual([
      '2026-12-10',
      '2026-12-10',
      '2026-12-11',
      '2026-12-11',
      '2026-12-13',
      '2026-12-13',
      '2026-12-17',
      '2026-12-24',
      '2026-12-31',
      '2027-01-09',
    ]);
    expect(tasks.some((task) => task.taskType === 'planting')).toBe(true);
    expect(
      tasks
        .filter((task) => task.safetyRequired)
        .map((task) => task.taskType)
        .sort(),
    ).toEqual(['fertilize', 'harvest', 'spray']);
    const firstWatering = tasks.find(
      (task) => task.taskType === 'watering' && task.dueDate === '2026-12-10',
    );
    expect(firstWatering?.instructions).toContain('mưa lớn 25 mm');
    expect(
      draft.warnings.some((item: string) => item.includes('2026-12-10')),
    ).toBe(true);

    // Draft lives only in Capture; no CarePlan/CareTask before confirm.
    expect(
      await prisma.carePlan.count({ where: { householdId: householdA } }),
    ).toBe(0);
    expect(
      await prisma.careTask.count({
        where: { plan: { householdId: householdA } },
      }),
    ).toBe(0);

    // Regenerating the same request yields identical deterministic payload.
    const second = await startCaptureTurn(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    expect(second.body.drafts[0].payload).toEqual(draft.payload);

    const idempotencyKey = `confirm-care-plan-${uuidv7()}`;
    const confirmRes = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      idempotencyKey,
    );
    expect(confirmRes.statusCode).toBe(201);
    const commit = confirmRes.json();
    expect(commit.createdRefs).toEqual([
      expect.objectContaining({
        entityType: 'CARE_PLAN',
        unitId: unitA,
        templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
        templateVersion: 1,
        supersededPlanId: null,
      }),
    ]);
    const planRef = commit.createdRefs[0];
    expect(planRef.taskIds).toHaveLength(10);

    const plan = await prisma.carePlan.findUniqueOrThrow({
      where: { id: planRef.planId },
      include: { tasks: true },
    });
    expect(plan).toMatchObject({
      householdId: householdA,
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 1,
      status: 'ACTIVE',
    });
    expect(plan.startDate.toISOString().slice(0, 10)).toBe('2026-12-10');
    expect(plan.tasks).toHaveLength(10);
    expect(plan.tasks.every((task) => task.status === 'PENDING')).toBe(true);
    expect(
      plan.tasks
        .filter((task) => task.safetyRequired)
        .map((task) => task.taskType)
        .sort(),
    ).toEqual(['fertilize', 'harvest', 'spray']);

    const outboxEvents = await prisma.outboxEvent.findMany({
      where: { householdId: householdA, type: 'care.plan.confirmed' },
    });
    expect(outboxEvents).toHaveLength(1);
    expect(outboxEvents[0]?.aggregateId).toBe(plan.id);

    // Replaying confirm with the same idempotency key returns the same result.
    const replay = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      idempotencyKey,
    );
    expect(replay.statusCode).toBe(201);
    expect(replay.json().commitId).toBe(commit.commitId);
    expect(
      await prisma.carePlan.count({ where: { householdId: householdA } }),
    ).toBe(1);
    expect(
      await prisma.outboxEvent.count({
        where: { householdId: householdA, type: 'care.plan.confirmed' },
      }),
    ).toBe(1);

    const plansRes = await app.inject({
      method: 'GET',
      url: '/api/v1/care/plans',
      headers: headers(),
    });
    expect(plansRes.statusCode).toBe(200);
    expect(plansRes.json().items).toHaveLength(1);
    expect(plansRes.json().items[0]).toMatchObject({
      id: plan.id,
      templateVersion: 1,
      status: 'ACTIVE',
      contextSnapshot: {
        policyVersion: 'care.mvp1.v1',
        weather: { available: true },
      },
    });
    expect(plansRes.json().items[0].tasks).toHaveLength(10);
    expect(plansRes.json().items[0].tasks[0].actions).toMatchObject({
      action: expect.any(String),
      canComplete: expect.any(Boolean),
    });

    // Ownership: another household cannot see the plan.
    const foreignPlan = await app.inject({
      method: 'GET',
      url: `/api/v1/care/plans/${plan.id}`,
      headers: headers(householdB, accountB),
    });
    expect(foreignPlan.statusCode).toBe(404);
    expect(foreignPlan.json()).toMatchObject({ code: 'CARE_PLAN_NOT_FOUND' });
    const foreignList = await app.inject({
      method: 'GET',
      url: '/api/v1/care/plans',
      headers: headers(householdB, accountB),
    });
    expect(foreignList.statusCode).toBe(200);
    expect(foreignList.json().items).toEqual([]);
  });

  it('drops the planting task when PLANTING already exists on day 0 and asks for missing template', async () => {
    const unitRauMuong = await createUnit(
      siteA,
      'CROP_WATER_SPINACH',
      'Rau muống',
      '2026-12-12T00:00:00.000Z',
    );
    await prisma.eventLog.create({
      data: {
        id: uuidv7(),
        householdId: householdA,
        unitId: unitRauMuong,
        siteId: siteA,
        eventType: 'PLANTING',
        occurredAt: new Date('2026-12-12T01:00:00.000Z'),
        timePrecision: 'DAY',
        source: 'MANUAL',
        payload: { note: 'Trồng rau muống' },
        createdBy: accountA,
      },
    });
    const { sessionId, body } = await startCaptureTurn(
      unitRauMuong,
      'Lập kế hoạch chăm sóc cho rau muống',
    );
    expect(body.state).toBe('CONFIRMING');
    const draft = body.drafts[0];
    expect(draft.payload).toMatchObject({
      intent: 'request_care_plan',
      templateId: SEED_CARE_TEMPLATE_IDS.rauMuong,
      templateVersion: 1,
      startDate: '2026-12-12',
      plantingSkipped: true,
    });
    const tasks = draft.payload.tasks as Array<{
      taskType: string;
      dueDate: string;
      safetyRequired: boolean;
    }>;
    expect(tasks).toHaveLength(9);
    expect(tasks.some((task) => task.taskType === 'planting')).toBe(false);
    expect(
      tasks.some(
        (task) => task.taskType === 'watering' && task.dueDate === '2026-12-12',
      ),
    ).toBe(true);

    const confirmRes = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      `confirm-rau-muong-${uuidv7()}`,
    );
    expect(confirmRes.statusCode).toBe(201);
    const planId = confirmRes.json().createdRefs[0].planId;
    const stored = await prisma.carePlan.findUniqueOrThrow({
      where: { id: planId },
      include: { tasks: true },
    });
    expect(stored.tasks).toHaveLength(9);
    expect(stored.tasks.some((task) => task.taskType === 'planting')).toBe(
      false,
    );

    // Species without an APPROVED template stays in Capture clarification.
    const unitChili = await createUnit(
      siteA,
      'CROP_CHILI',
      'Ớt',
      '2026-12-10T00:00:00.000Z',
    );
    const missing = await startCaptureTurn(
      unitChili,
      'Lập kế hoạch chăm sóc cho ớt',
    );
    expect(missing.body.state).toBe('CLARIFYING');
    expect(missing.body.drafts[0].missingRequired).toEqual(['template']);
    expect(missing.body.assistantQuestion).toMatch(/mẫu kế hoạch/i);
    expect(missing.body.options).toEqual(
      expect.arrayContaining([
        { value: unitA, label: 'Cải ngọt - Luống Hộ A' },
      ]),
    );
    expect(
      missing.body.options.some(
        (option: { value: string }) => option.value === unitChili,
      ),
    ).toBe(false);
    expect(await prisma.carePlan.count({ where: { unitId: unitChili } })).toBe(
      0,
    );

    // A free-text reply naming another crop switches the draft unit instead
    // of keeping the old chili unit and staying stuck in CLARIFYING.
    const textRetry = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missing.sessionId}/turns`,
      headers: headers(),
      payload: { text: 'cải ngọt' },
    });
    expect(textRetry.statusCode).toBe(201);
    expect(textRetry.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitA,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });
    expect(textRetry.json().drafts[0].payload.tasks).toHaveLength(10);

    // Selecting another unit from the offered options also changes the draft.
    const missingForChip = await startCaptureTurn(
      unitChili,
      'Lập kế hoạch chăm sóc cho ớt',
    );
    expect(missingForChip.body.state).toBe('CLARIFYING');
    const chipRetry = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missingForChip.sessionId}/turns`,
      headers: headers(),
      payload: {
        chip: { slot: 'target', value: unitA, label: 'Cải ngọt' },
      },
    });
    expect(chipRetry.statusCode).toBe(201);
    expect(chipRetry.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitA,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });

    // New request text wins over a stale screen unit in buildCaptureDraft.
    const switched = await startCaptureTurn(
      unitChili,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    expect(switched.body.state).toBe('CONFIRMING');
    expect(switched.body.drafts[0].payload).toMatchObject({
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
    });
    expect(await prisma.carePlan.count({ where: { unitId: unitChili } })).toBe(
      0,
    );
  });

  it('clarifies care template by full option label or chip value with duplicate species', async () => {
    const farmA = await prisma.farm.findFirstOrThrow({
      where: { householdId: householdA },
    });
    const siteA2 = uuidv7();
    await prisma.site.create({
      data: {
        id: siteA2,
        farmId: farmA.id,
        type: 'LUONG',
        name: 'Luống Hộ A 2',
        status: 'ACTIVE',
      },
    });
    const unitCabbage2 = await createUnit(
      siteA2,
      'CROP_CABBAGE_SWEET',
      'Cải ngọt',
      '2026-12-10T00:00:00.000Z',
    );
    const unitChili = await createUnit(
      siteA,
      'CROP_CHILI',
      'Ớt',
      '2026-12-10T00:00:00.000Z',
    );

    const missing = await startCaptureTurn(
      unitChili,
      'Lập kế hoạch chăm sóc cho ớt',
    );
    expect(missing.body.state).toBe('CLARIFYING');
    const options = missing.body.options as Array<{
      value: string;
      label: string;
    }>;
    expect(options).toContainEqual({
      value: unitA,
      label: 'Cải ngọt - Luống Hộ A',
    });
    expect(options).toContainEqual({
      value: unitCabbage2,
      label: 'Cải ngọt - Luống Hộ A 2',
    });
    const optionA = options.find((option) => option.value === unitA);
    if (!optionA) throw new Error('missing unit A option');

    const textPick = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missing.sessionId}/turns`,
      headers: headers(),
      payload: { text: optionA.label },
    });
    expect(textPick.statusCode).toBe(201);
    expect(textPick.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitA,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });

    // Same species on the same site produces an identical label; the option
    // value (unit id) must still select the exact chip target.
    const unitCabbageSameSite = await createUnit(
      siteA,
      'CROP_CABBAGE_SWEET',
      'Cải ngọt',
      '2026-12-10T00:00:00.000Z',
    );
    const missingChip = await startCaptureTurn(
      unitChili,
      'Lập kế hoạch chăm sóc cho ớt',
    );
    expect(missingChip.body.state).toBe('CLARIFYING');
    const chipPick = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missingChip.sessionId}/turns`,
      headers: headers(),
      payload: {
        chip: {
          slot: 'template',
          value: unitCabbageSameSite,
          label: 'Cải ngọt - Luống Hộ A',
        },
      },
    });
    expect(chipPick.statusCode).toBe(201);
    expect(chipPick.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitCabbageSameSite,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });
    expect(chipPick.json().drafts[0].payload.tasks).toHaveLength(10);
  });

  it('rejects confirm when the template is no longer APPROVED', async () => {
    const templateId = uuidv7();
    await prisma.careTemplate.create({
      data: {
        id: templateId,
        code: `test.care.${run}-cucumber`,
        name: 'Dưa leo test',
        status: 'APPROVED',
        version: 1,
        scope: {
          speciesIds: ['CROP_CUCUMBER'],
          speciesLabels: ['dưa leo'],
          regionCodes: [],
          seasons: [],
        },
        stages: [
          {
            name: 'Chăm sóc',
            tasks: [
              {
                taskType: 'watering',
                offsetDays: 0,
                title: 'Tưới dưa leo',
                instructions: 'Tưới đều.',
                safetyRequired: false,
              },
              {
                taskType: 'harvest',
                offsetDays: 2,
                title: 'Thu dưa leo',
                instructions: 'Kiểm tra an toàn trước khi thu.',
                safetyRequired: true,
              },
            ],
          },
        ],
        approvedAt: new Date(),
      },
    });
    const unitCucumber = await createUnit(
      siteA,
      'CROP_CUCUMBER',
      'Dưa leo',
      '2026-12-10T00:00:00.000Z',
    );
    const { sessionId, body } = await startCaptureTurn(
      unitCucumber,
      'Lập kế hoạch chăm sóc cho dưa leo',
    );
    expect(body.state).toBe('CONFIRMING');
    expect(body.drafts[0].payload.templateId).toBe(templateId);
    expect(body.drafts[0].payload.tasks).toHaveLength(2);
    await prisma.careTemplate.update({
      where: { id: templateId },
      data: { status: 'RETIRED', retiredAt: new Date() },
    });
    const confirmRes = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      `confirm-retired-${uuidv7()}`,
    );
    expect(confirmRes.statusCode).toBe(409);
    expect(confirmRes.json()).toMatchObject({
      code: 'CARE_TEMPLATE_UNAVAILABLE',
      details: {
        templateId,
        currentStatus: 'RETIRED',
      },
    });
    expect(
      await prisma.carePlan.count({ where: { unitId: unitCucumber } }),
    ).toBe(0);
  });

  it('rejects confirm on template scope mismatch or invalid UUID draft fields', async () => {
    const templateId = uuidv7();
    await prisma.careTemplate.create({
      data: {
        id: templateId,
        code: `test.care.${run}-scope`,
        name: 'Dưa leo scope test',
        status: 'APPROVED',
        version: 1,
        scope: {
          speciesIds: ['CROP_CUCUMBER'],
          speciesLabels: ['dưa leo'],
          regionCodes: [provinceA],
          seasons: [],
        },
        stages: [
          {
            name: 'Chăm sóc',
            tasks: [
              {
                taskType: 'watering',
                offsetDays: 0,
                title: 'Tưới dưa leo scope',
                instructions: 'Tưới đều.',
                safetyRequired: false,
              },
            ],
          },
        ],
        approvedAt: new Date(),
      },
    });
    const unitCucumber = await createUnit(
      siteA,
      'CROP_CUCUMBER',
      'Dưa leo',
      '2026-12-10T00:00:00.000Z',
    );
    const { sessionId, body } = await startCaptureTurn(
      unitCucumber,
      'Lập kế hoạch chăm sóc cho dưa leo',
    );
    expect(body.state).toBe('CONFIRMING');
    expect(body.drafts[0].payload.templateId).toBe(templateId);

    await prisma.careTemplate.update({
      where: { id: templateId },
      data: {
        scope: {
          speciesIds: ['CROP_CUCUMBER'],
          speciesLabels: ['dưa leo'],
          regionCodes: ['ZZ'],
          seasons: [],
        },
      },
    });
    const scopedConfirm = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      `confirm-scope-${uuidv7()}`,
    );
    expect(scopedConfirm.statusCode).toBe(409);
    expect(scopedConfirm.json()).toMatchObject({
      code: 'CARE_TEMPLATE_SCOPE_MISMATCH',
      details: { templateId, unitId: unitCucumber },
    });
    expect(
      await prisma.carePlan.count({ where: { unitId: unitCucumber } }),
    ).toBe(0);

    const baseDraft = {
      operation: 'CREATE' as const,
      entityType: 'CARE_PLAN' as const,
      fieldProvenance: [],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'AWAITING_CONFIRM' as const,
    };
    await expect(
      prisma.$transaction((tx) =>
        care.commitCaptureDraft(tx, {
          householdId: householdA,
          actorId: accountA,
          captureSessionId: uuidv7(),
          draft: {
            ...baseDraft,
            payload: {
              intent: 'request_care_plan',
              unitId: 'not-a-uuid',
              templateId,
              templateVersion: 1,
            },
          },
        }),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_CARE_PLAN_DRAFT',
      details: { field: 'unitId' },
    });
    await expect(
      prisma.$transaction((tx) =>
        care.commitCaptureDraft(tx, {
          householdId: householdA,
          actorId: accountA,
          captureSessionId: uuidv7(),
          draft: {
            ...baseDraft,
            payload: {
              intent: 'request_care_plan',
              unitId: unitCucumber,
              templateId: 'not-a-uuid',
              templateVersion: 1,
            },
          },
        }),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_CARE_PLAN_DRAFT',
      details: { field: 'templateId' },
    });
  });

  it('completes normal tasks idempotently with EventLog, gates safety tasks, skips and reschedules with version', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const tasks = created.plan.tasks as Array<{
      id: string;
      taskType: string;
      status: string;
      safetyRequired: boolean;
      version: number;
    }>;
    const normalTasks = tasks.filter(
      (task) => !task.safetyRequired && task.status === 'PENDING',
    );
    const watering = normalTasks.find((task) => task.taskType === 'watering');
    const check = normalTasks.find((task) => task.taskType === 'check');
    const anotherNormal = normalTasks.filter(
      (task) => task.id !== watering?.id && task.id !== check?.id,
    )[0];
    const safetyTask = tasks.find((task) => task.safetyRequired);
    if (!watering || !check || !anotherNormal || !safetyTask) {
      throw new Error('missing seeded plan tasks');
    }

    const initialEvents = await prisma.eventLog.count({
      where: { householdId: householdA },
    });
    const key = `complete-task-${uuidv7()}`;
    const completeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: key },
    });
    expect(completeRes.statusCode).toBe(200);
    const completed = completeRes.json();
    expect(completed).toMatchObject({
      replayed: false,
      task: {
        id: watering.id,
        status: 'DONE',
        completedEventId: expect.any(String),
      },
      event: {
        eventId: expect.any(String),
        eventType: 'WATERING',
        unitId: unitA,
      },
    });
    expect(completed.task.completedEventId).toBe(completed.event.id);
    const events = await prisma.eventLog.findMany({
      where: { householdId: householdA },
    });
    expect(events).toHaveLength(initialEvents + 1);
    const loggedEvent = events.find((event) => event.id === completed.event.id);
    expect(loggedEvent).toMatchObject({
      unitId: unitA,
      siteId: siteA,
      eventType: 'WATERING',
      source: 'MANUAL',
      createdBy: accountA,
    });
    expect(loggedEvent?.payload).toMatchObject({
      careTaskId: watering.id,
      taskId: watering.id,
      planId: created.planId,
      taskType: 'watering',
    });

    // Retry with the same key returns the original result and does not duplicate.
    const replay = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: key },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      replayed: true,
      event: { id: completed.event.id },
    });
    expect(
      await prisma.eventLog.count({ where: { householdId: householdA } }),
    ).toBe(initialEvents + 1);

    // Same key on another task is rejected; different key on DONE is rejected.
    const reusedKey = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: key },
    });
    expect(reusedKey.statusCode).toBe(409);
    expect(reusedKey.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    const otherKeyDone = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `another-${uuidv7()}` },
    });
    expect(otherKeyDone.statusCode).toBe(409);
    expect(otherKeyDone.json()).toMatchObject({
      code: 'CARE_TASK_ALREADY_COMPLETED',
    });

    // Safety-required task cannot be completed through the generic endpoint.
    const eventsBeforeSafety = await prisma.eventLog.count({
      where: { householdId: householdA },
    });
    const safetyRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${safetyTask.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `safety-${uuidv7()}` },
    });
    expect(safetyRes.statusCode).toBe(409);
    expect(safetyRes.json()).toMatchObject({
      code: 'CARE_TASK_SAFETY_REQUIRED',
      details: {
        taskId: safetyTask.id,
        action: 'OPEN_SAFETY_FLOW',
        intent: 'record_input_application',
        safetyRequired: true,
      },
    });
    const safetyAfter = await prisma.careTask.findUniqueOrThrow({
      where: { id: safetyTask.id },
    });
    expect(safetyAfter.status).toBe('PENDING');
    expect(
      await prisma.eventLog.count({ where: { householdId: householdA } }),
    ).toBe(eventsBeforeSafety);

    // Skip keeps prior events and stores the reason; replaying with the same key is idempotent.
    const skipKey = `skip-task-${uuidv7()}`;
    const skipRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: {
        reason: 'Trời mưa nên chưa kiểm tra',
        idempotencyKey: skipKey,
      },
    });
    expect(skipRes.statusCode).toBe(200);
    expect(skipRes.json()).toMatchObject({
      id: check.id,
      status: 'SKIPPED',
      skippedReason: 'Trời mưa nên chưa kiểm tra',
      actions: { action: 'NONE', canComplete: false },
    });
    const skipReplay = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: { idempotencyKey: skipKey },
    });
    expect(skipReplay.statusCode).toBe(200);
    expect(skipReplay.json()).toMatchObject({
      id: check.id,
      status: 'SKIPPED',
      skippedReason: 'Trời mưa nên chưa kiểm tra',
      version: check.version + 1,
    });
    const skipOtherKey = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: { idempotencyKey: `skip-other-${uuidv7()}` },
    });
    expect(skipOtherKey.statusCode).toBe(409);
    expect(skipOtherKey.json()).toMatchObject({
      code: 'CARE_TASK_ALREADY_SKIPPED',
    });
    const skipAgain = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: {},
    });
    expect(skipAgain.statusCode).toBe(200);
    expect(skipAgain.json().status).toBe('SKIPPED');
    expect(
      await prisma.eventLog.count({ where: { householdId: householdA } }),
    ).toBe(initialEvents + 1);
    const completeSkipped = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `skipped-${uuidv7()}` },
    });
    expect(completeSkipped.statusCode).toBe(409);
    expect(completeSkipped.json()).toMatchObject({
      code: 'CARE_TASK_NOT_COMPLETABLE',
    });

    // Reschedule requires the current version; replaying the same target returns 200 without bumping version.
    const rescheduleKey = `reschedule-task-${uuidv7()}`;
    const rescheduleRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-22',
        dueTime: '08:00',
        expectedVersion: anotherNormal.version,
        idempotencyKey: rescheduleKey,
      },
    });
    expect(rescheduleRes.statusCode).toBe(200);
    expect(rescheduleRes.json()).toMatchObject({
      id: anotherNormal.id,
      dueDate: '2026-12-22',
      dueTime: '08:00',
      status: 'PENDING',
      version: anotherNormal.version + 1,
    });
    const rescheduleReplay = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-22',
        dueTime: '08:00',
        expectedVersion: anotherNormal.version,
        idempotencyKey: rescheduleKey,
      },
    });
    expect(rescheduleReplay.statusCode).toBe(200);
    expect(rescheduleReplay.json()).toMatchObject({
      id: anotherNormal.id,
      dueDate: '2026-12-22',
      dueTime: '08:00',
      status: 'PENDING',
      version: anotherNormal.version + 1,
    });
    const stale = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-23',
        expectedVersion: anotherNormal.version,
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      code: 'CARE_TASK_VERSION_CONFLICT',
      details: { currentVersion: anotherNormal.version + 1 },
    });
    const invalidDate = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-02-30',
        expectedVersion: anotherNormal.version + 1,
      },
    });
    expect(invalidDate.statusCode).toBe(400);
    expect(invalidDate.json()).toMatchObject({ code: 'INVALID_DUE_DATE' });
    const rescheduleDone = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-23',
        expectedVersion: watering.version,
      },
    });
    expect(rescheduleDone.statusCode).toBe(409);
    expect(rescheduleDone.json()).toMatchObject({
      code: 'CARE_TASK_NOT_RESCHEDULABLE',
    });

    // Ownership: household B cannot mutate household A tasks.
    for (const [path, payload] of [
      [
        `/api/v1/care/tasks/${anotherNormal.id}/complete`,
        { idempotencyKey: `foreign-${uuidv7()}` },
      ],
      [`/api/v1/care/tasks/${anotherNormal.id}/skip`, { reason: 'x' }],
      [
        `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
        { dueDate: '2026-12-24', expectedVersion: anotherNormal.version + 1 },
      ],
    ] as const) {
      const response = await app.inject({
        method: 'POST',
        url: path,
        headers: headers(householdB, accountB),
        payload,
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toMatchObject({ code: 'CARE_TASK_NOT_FOUND' });
    }
  });

  it('guards concurrent skip/complete races without overwriting final task state', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const candidates = await prisma.careTask.findMany({
      where: {
        planId: created.planId,
        status: 'PENDING',
        safetyRequired: false,
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    });
    const raceTask = candidates[0];
    const doubleSkipTask = candidates[1];
    if (!raceTask || !doubleSkipTask) {
      throw new Error('missing normal tasks');
    }

    const [skipRes, completeRes] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${raceTask.id}/skip`,
        headers: headers(),
        payload: { reason: 'skip racer' },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${raceTask.id}/complete`,
        headers: headers(),
        payload: { idempotencyKey: `race-complete-${uuidv7()}` },
      }),
    ]);
    expect([skipRes.statusCode, completeRes.statusCode].sort()).toEqual([
      200, 409,
    ]);
    const racedTask = await prisma.careTask.findUniqueOrThrow({
      where: { id: raceTask.id },
    });
    expect(racedTask.version).toBe(raceTask.version + 1);
    if (racedTask.status === 'DONE') {
      expect(completeRes.statusCode).toBe(200);
      expect(skipRes.statusCode).toBe(409);
      expect(
        await prisma.eventLog.count({
          where: { householdId: householdA, unitId: unitA },
        }),
      ).toBe(1);
    } else {
      expect(racedTask.status).toBe('SKIPPED');
      expect(skipRes.statusCode).toBe(200);
      expect(completeRes.statusCode).toBe(409);
      expect(
        await prisma.eventLog.count({
          where: { householdId: householdA, unitId: unitA },
        }),
      ).toBe(0);
    }

    const [skipA, skipB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${doubleSkipTask.id}/skip`,
        headers: headers(),
        payload: { reason: 'skip A' },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${doubleSkipTask.id}/skip`,
        headers: headers(),
        payload: { reason: 'skip B' },
      }),
    ]);
    expect(skipA.statusCode).toBe(200);
    expect(skipB.statusCode).toBe(200);
    expect(skipA.json().status).toBe('SKIPPED');
    expect(skipB.json().status).toBe('SKIPPED');
    const skippedOnce = await prisma.careTask.findUniqueOrThrow({
      where: { id: doubleSkipTask.id },
    });
    expect(skippedOnce.status).toBe('SKIPPED');
    expect(skippedOnce.version).toBe(doubleSkipTask.version + 1);
    expect(['skip A', 'skip B']).toContain(skippedOnce.skippedReason);
  });

  it('supersedes the previous ACTIVE plan and cancels its pending tasks on re-confirm', async () => {
    const first = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdA,
      accountA,
      'care-confirm-first',
    );
    const oldTask = (
      first.plan.tasks as Array<{ id: string; status: string }>
    )[0];
    if (!oldTask) throw new Error('missing task');
    const second = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdA,
      accountA,
      'care-confirm-second',
    );
    expect(second.planId).not.toBe(first.planId);
    const plans = await prisma.carePlan.findMany({
      where: { unitId: unitA },
      include: { tasks: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(plans).toHaveLength(2);
    const oldPlan = plans.find((plan) => plan.id === first.planId);
    const newPlan = plans.find((plan) => plan.id === second.planId);
    expect(oldPlan?.status).toBe('SUPERSEDED');
    expect(newPlan?.status).toBe('ACTIVE');
    expect(oldPlan?.tasks.every((task) => task.status === 'CANCELLED')).toBe(
      true,
    );
    expect(plans.filter((plan) => plan.status === 'ACTIVE')).toHaveLength(1);

    const oldComplete = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${oldTask.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `old-plan-${uuidv7()}` },
    });
    expect(oldComplete.statusCode).toBe(409);
    expect(oldComplete.json()).toMatchObject({
      code: 'CARE_TASK_NOT_COMPLETABLE',
    });
    const oldSkip = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${oldTask.id}/skip`,
      headers: headers(),
      payload: {},
    });
    expect(oldSkip.statusCode).toBe(409);
    expect(oldSkip.json()).toMatchObject({ code: 'CARE_PLAN_CLOSED' });
    const oldReschedule = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${oldTask.id}/reschedule`,
      headers: headers(),
      payload: { dueDate: '2026-12-30', expectedVersion: 1 },
    });
    expect(oldReschedule.statusCode).toBe(409);
    expect(oldReschedule.json()).toMatchObject({ code: 'CARE_PLAN_CLOSED' });
  });

  it('groups tasks into today/tomorrow/overdue using Vietnam business dates and enforces ownership', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const tasks = created.plan.tasks as Array<{
      id: string;
      taskType: string;
      safetyRequired: boolean;
    }>;
    const normal = tasks.filter((task) => !task.safetyRequired);
    const safety = tasks.find((task) => task.safetyRequired);
    const [overdueTask, todayTask, tomorrowTask] = normal;
    if (!overdueTask || !todayTask || !tomorrowTask || !safety) {
      throw new Error('missing tasks');
    }
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: overdueTask.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: todayTask.id },
      data: { dueDate: new Date('2026-12-19T00:00:00.000Z'), dueTime: '07:00' },
    });
    await prisma.careTask.update({
      where: { id: safety.id },
      data: { dueDate: new Date('2026-12-19T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: tomorrowTask.id },
      data: { dueDate: new Date('2026-12-20T00:00:00.000Z') },
    });

    // 2026-12-18T18:00Z is already 2026-12-19 01:00 in Vietnam.
    fakeNow = new Date('2026-12-18T18:00:00.000Z');
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/care/today',
      headers: headers(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      timezone: 'Asia/Ho_Chi_Minh',
      date: '2026-12-19',
    });
    expect(body.overdue.map((task: { id: string }) => task.id)).toEqual([
      overdueTask.id,
    ]);
    expect(body.today.map((task: { id: string }) => task.id).sort()).toEqual(
      [todayTask.id, safety.id].sort(),
    );
    expect(body.tomorrow.map((task: { id: string }) => task.id)).toEqual([
      tomorrowTask.id,
    ]);
    const todaySafety = body.today.find(
      (task: { id: string }) => task.id === safety.id,
    );
    expect(todaySafety).toMatchObject({
      safetyRequired: true,
      actions: {
        action: 'SAFETY_FLOW',
        canComplete: false,
        safetyFlowRequired: true,
        safetyFlowIntent: 'record_input_application',
      },
      unit: { id: unitA, speciesLabel: 'Cải ngọt', siteId: siteA },
      plan: { id: created.planId, status: 'ACTIVE', templateVersion: 1 },
    });
    const todayNormal = body.today.find(
      (task: { id: string }) => task.id === todayTask.id,
    );
    expect(todayNormal).toMatchObject({
      dueDate: '2026-12-19',
      dueTime: '07:00',
      actions: { action: 'COMPLETE', canComplete: true },
    });

    // Completing today's task removes it from today's list.
    const completeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${todayTask.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `today-complete-${uuidv7()}` },
    });
    expect(completeRes.statusCode).toBe(200);
    const afterComplete = await app.inject({
      method: 'GET',
      url: '/api/v1/care/today',
      headers: headers(),
    });
    expect(
      afterComplete.json().today.map((task: { id: string }) => task.id),
    ).not.toContain(todayTask.id);

    // Empty household has a structured empty response.
    const empty = await app.inject({
      method: 'GET',
      url: '/api/v1/care/today',
      headers: headers(householdB, accountB),
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({
      timezone: 'Asia/Ho_Chi_Minh',
      date: '2026-12-19',
      today: [],
      tomorrow: [],
      overdue: [],
    });
  });

  it('scheduler emits VN-date reminders once via outbox, honors preferences/quiet hours and dedupes notifications', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdA,
      accountA,
      'care-confirm-scheduler',
    );
    const allTasks = await prisma.careTask.findMany({
      where: { planId: created.planId },
      orderBy: { createdAt: 'asc' },
    });
    const normal = allTasks.filter((task) => !task.safetyRequired);
    const safety = allTasks.find((task) => task.safetyRequired);
    const [dueTask, overdueTask, futureTask] = normal;
    if (!dueTask || !overdueTask || !futureTask || !safety) {
      throw new Error('missing tasks');
    }
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: dueTask.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: overdueTask.id },
      data: { dueDate: new Date('2026-12-17T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: safety.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });

    const firstTick = await scheduler.tick();
    expect(firstTick).toEqual({
      scanned: 3,
      markedOverdue: 1,
      emitted: 3,
      skipped: 0,
    });
    const overdueStored = await prisma.careTask.findUniqueOrThrow({
      where: { id: overdueTask.id },
    });
    expect(overdueStored.status).toBe('OVERDUE');
    const dueOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdA,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(dueOutbox).toHaveLength(3);
    expect(
      dueOutbox.filter((event) => event.type === 'care.task.due'),
    ).toHaveLength(2);
    expect(
      dueOutbox.filter((event) => event.type === 'care.task.overdue'),
    ).toHaveLength(1);

    const secondTick = await scheduler.tick();
    expect(secondTick).toEqual({
      scanned: 3,
      markedOverdue: 0,
      emitted: 0,
      skipped: 3,
    });
    expect(
      await prisma.outboxEvent.count({
        where: {
          householdId: householdA,
          type: { in: ['care.task.due', 'care.task.overdue'] },
        },
      }),
    ).toBe(3);

    await dispatcher.processBatch();
    const received = await prisma.notification.findMany({
      where: {
        householdId: householdA,
        category: { in: ['CARE_REMINDER', 'SAFETY_ALERT'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(received).toHaveLength(3);
    const categories = received.map((item) => item.category).sort();
    expect(categories).toEqual([
      'CARE_REMINDER',
      'CARE_REMINDER',
      'SAFETY_ALERT',
    ]);
    const normalNotifications = received.filter(
      (item) => item.category === 'CARE_REMINDER',
    );
    expect(
      normalNotifications.every((item) => item.priority === 'NORMAL'),
    ).toBe(true);
    expect(
      normalNotifications.every((item) =>
        item.sourceEventId.startsWith('care.task:'),
      ),
    ).toBe(true);
    expect(
      normalNotifications.some(
        (item) =>
          item.sourceEventId.includes(dueTask.id) &&
          item.sourceEventId.endsWith(':2026-12-18:due'),
      ),
    ).toBe(true);
    expect(
      normalNotifications.some((item) => item.title.includes('quá hạn')),
    ).toBe(true);
    expect(
      received.some((item) => item.sourceEventId.includes(futureTask.id)),
    ).toBe(false);
    const safetyNotification = received.find(
      (item) => item.category === 'SAFETY_ALERT',
    );
    expect(safetyNotification).toMatchObject({
      priority: 'HIGH',
      sourceEventId: `care.task:${safety.id}:2026-12-18:due`,
      payloadRefs: {
        taskId: safety.id,
        action: 'SAFETY_FLOW',
        intent: 'record_input_application',
      },
    });
    expect(safetyNotification?.body).toContain('an toàn');

    // Re-dispatching the same source event (new outbox aggregateId) is deduped.
    await prisma.$transaction((tx) =>
      outbox.add(tx, {
        type: 'care.task.due',
        aggregateId: `${dueTask.id}:2026-12-18:duplicate`,
        householdId: householdA,
        payload: {
          taskId: dueTask.id,
          planId: created.planId,
          unitId: unitA,
          title: dueTask.title,
          taskType: dueTask.taskType,
          dueDate: '2026-12-18',
          dueTime: dueTask.dueTime,
          safetyRequired: false,
        },
      }),
    );
    await dispatcher.processBatch();
    expect(
      await prisma.notification.count({
        where: {
          householdId: householdA,
          category: { in: ['CARE_REMINDER', 'SAFETY_ALERT'] },
        },
      }),
    ).toBe(3);

    // Explicit safety.alert.raised events also dedupe and rank urgent.
    for (const suffix of ['first', 'second']) {
      await prisma.$transaction((tx) =>
        outbox.add(tx, {
          type: 'safety.alert.raised',
          aggregateId: `safety-alert-${run}-${suffix}`,
          householdId: householdA,
          payload: {
            alertId: `safety-alert-${run}`,
            title: 'Cảnh báo cách ly',
            message: 'Cần kiểm tra thời gian cách ly trước khi thu hoạch.',
            severity: 'SEVERE',
            unitId: unitA,
          },
        }),
      );
    }
    await dispatcher.processBatch();
    const safetyAlerts = await prisma.notification.findMany({
      where: {
        householdId: householdA,
        category: 'SAFETY_ALERT',
        sourceEventId: `safety:safety-alert-${run}`,
      },
    });
    expect(safetyAlerts).toHaveLength(1);
    expect(safetyAlerts[0]).toMatchObject({
      priority: 'URGENT',
      title: 'Cảnh báo cách ly',
    });

    // Household B: reminder preference off and quiet hours suppress reminders.
    const planB = await createCarePlan(
      unitB,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdB,
      accountB,
      'care-confirm-b',
    );
    const tasksB = await prisma.careTask.findMany({
      where: { planId: planB.planId },
      orderBy: { createdAt: 'asc' },
    });
    const dueB = tasksB.find((task) => !task.safetyRequired);
    if (!dueB) throw new Error('missing task B');
    await prisma.careTask.updateMany({
      where: { planId: planB.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: dueB.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.household.update({
      where: { id: householdB },
      data: { reminderEnabled: false },
    });
    const disabledTick = await scheduler.tick();
    expect(disabledTick.emitted).toBe(0);
    expect(
      await prisma.outboxEvent.count({
        where: {
          householdId: householdB,
          type: { in: ['care.task.due', 'care.task.overdue'] },
        },
      }),
    ).toBe(0);
    expect(
      await notifications.createForHousehold({
        householdId: householdB,
        category: 'CARE_REMINDER',
        sourceEventId: `direct-reminder-${run}`,
        title: 'Nhắc việc',
        body: 'Nội dung nhắc việc',
        payloadRefs: {},
      }),
    ).toBeNull();

    await prisma.household.update({
      where: { id: householdB },
      data: {
        reminderEnabled: true,
        quietHoursStart: '09:00',
        quietHoursEnd: '11:00',
      },
    });
    // 2026-12-18T03:00Z = 10:00 VN -> inside quiet hours.
    const quietTick = await scheduler.tick();
    expect(quietTick.emitted).toBe(0);
    // 2026-12-18T05:00Z = 12:00 VN -> outside quiet hours.
    fakeNow = new Date('2026-12-18T05:00:00.000Z');
    const activeTick = await scheduler.tick();
    expect(activeTick.emitted).toBe(1);
    await dispatcher.processBatch();
    const bNotifications = await prisma.notification.findMany({
      where: { householdId: householdB, category: 'CARE_REMINDER' },
    });
    expect(bNotifications).toHaveLength(1);
    expect(bNotifications[0]).toMatchObject({
      category: 'CARE_REMINDER',
      sourceEventId: `care.task:${dueB.id}:2026-12-18:due`,
    });
    // Safety alerts still bypass the reminder preference.
    const safetyDirect = await notifications.createForHousehold({
      householdId: householdB,
      category: 'SAFETY_ALERT',
      sourceEventId: `safety:direct-${run}`,
      title: 'Cảnh báo an toàn trực tiếp',
      body: 'Nội dung cảnh báo an toàn.',
      payloadRefs: { alertId: `direct-${run}` },
    });
    expect(safetyDirect).toMatchObject({
      category: 'SAFETY_ALERT',
      priority: 'HIGH',
    });
  });

  it('emits care.task.overdue after an earlier care.task.due reminder', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const tasks = await prisma.careTask.findMany({
      where: { planId: created.planId },
      orderBy: { createdAt: 'asc' },
    });
    const target = tasks.find((task) => !task.safetyRequired);
    if (!target) throw new Error('missing normal task');
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: target.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });

    const first = await scheduler.tick();
    expect(first).toEqual({
      scanned: 1,
      markedOverdue: 0,
      emitted: 1,
      skipped: 0,
    });
    let reminderOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdA,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(reminderOutbox.map((event) => event.type)).toEqual([
      'care.task.due',
    ]);

    fakeNow = new Date('2026-12-19T03:00:00.000Z'); // next VN day, 10:00
    const second = await scheduler.tick();
    expect(second).toEqual({
      scanned: 1,
      markedOverdue: 1,
      emitted: 1,
      skipped: 0,
    });
    reminderOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdA,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(reminderOutbox.map((event) => event.type)).toEqual([
      'care.task.due',
      'care.task.overdue',
    ]);
    expect(reminderOutbox[1]?.payload).toMatchObject({
      taskId: target.id,
      dueDate: '2026-12-18',
      status: 'OVERDUE',
    });
    const third = await scheduler.tick();
    expect(third.emitted).toBe(0);

    await dispatcher.processBatch();
    const notes = await prisma.notification.findMany({
      where: { householdId: householdA, category: 'CARE_REMINDER' },
    });
    expect(notes).toHaveLength(2);
    expect(notes.map((note) => note.sourceEventId).sort()).toEqual(
      [
        `care.task:${target.id}:2026-12-18:due`,
        `care.task:${target.id}:2026-12-18:overdue`,
      ].sort(),
    );
  });

  it('emits safety-required reminders despite disabled preferences and quiet hours', async () => {
    const created = await createCarePlan(
      unitB,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdB,
      accountB,
      'care-confirm-safety',
    );
    const tasks = await prisma.careTask.findMany({
      where: { planId: created.planId },
      orderBy: { createdAt: 'asc' },
    });
    const safetyTasks = tasks.filter((task) => task.safetyRequired);
    const normal = tasks.find((task) => !task.safetyRequired);
    const [safety0, safety1, safety2] = safetyTasks;
    if (!safety0 || !safety1 || !safety2 || !normal) {
      throw new Error('missing safety/normal tasks');
    }
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: normal.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.careTask.updateMany({
      where: { id: { in: [safety0.id, safety1.id] } },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.household.update({
      where: { id: householdB },
      data: { reminderEnabled: false },
    });
    const disabledTick = await scheduler.tick();
    expect(disabledTick).toMatchObject({ scanned: 3, emitted: 2, skipped: 1 });

    await prisma.careTask.update({
      where: { id: safety2.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.household.update({
      where: { id: householdB },
      data: {
        reminderEnabled: true,
        quietHoursStart: '09:00',
        quietHoursEnd: '11:00',
      },
    });
    // 2026-12-18T03:30Z = 10:30 VN, inside quiet hours.
    fakeNow = new Date('2026-12-18T03:30:00.000Z');
    const quietTick = await scheduler.tick();
    expect(quietTick.emitted).toBe(1);

    const reminderOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdB,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
    });
    expect(reminderOutbox).toHaveLength(3);
    const taskIds = reminderOutbox.map((event) => {
      const payload = event.payload;
      return typeof payload === 'object' &&
        payload !== null &&
        'taskId' in payload &&
        typeof payload.taskId === 'string'
        ? payload.taskId
        : undefined;
    });
    expect(taskIds.sort()).toEqual([safety0.id, safety1.id, safety2.id].sort());
    expect(taskIds).not.toContain(normal.id);

    await dispatcher.processBatch();
    const safetyNotes = await prisma.notification.findMany({
      where: { householdId: householdB, category: 'SAFETY_ALERT' },
    });
    expect(safetyNotes).toHaveLength(3);
    expect(safetyNotes.every((note) => note.priority === 'HIGH')).toBe(true);
    expect(safetyNotes.map((note) => note.sourceEventId).sort()).toEqual(
      [safety0.id, safety1.id, safety2.id]
        .map((id) => `care.task:${id}:2026-12-18:due`)
        .sort(),
    );
  });

  it('proposePlan and getActivePlanContext expose active plan context for the assistant adapter', async () => {
    const proposal = await care.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho cải ngọt',
      unitId: unitA,
    });
    expect(proposal.available).toBe(true);
    if (!proposal.available) throw new Error('expected plan proposal');
    expect(proposal.proposal.tasks).toHaveLength(10);
    expect(proposal.proposal.templateRef).toEqual({
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      version: 1,
    });
    expect(proposal.draft.drafts[0]?.entityType).toBe('CARE_PLAN');
    expect(extractionCalls).toEqual([]);

    const before = await care.getActivePlanContext(householdA, [unitA]);
    expect(before).toMatchObject({
      available: true,
      activePlan: null,
      upcomingTasks: [],
    });
    const missing = await care.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho ớt',
    });
    expect(missing).toMatchObject({
      available: true,
      proposal: { tasks: [] },
      draft: {
        drafts: [
          {
            entityType: 'CARE_PLAN',
            missingRequired: ['target'],
          },
        ],
      },
    });

    // The real adapter (#25 CarePlanningPort) maps the service result and
    // exposes partial drafts so the assistant can open a CLARIFY capture.
    const adapterContext: ContextSnapshot = {
      version: 'context.v1',
      builtAt: new Date().toISOString(),
      household: {
        householdId: householdA,
        provinceCode: provinceA,
        communeCode: communeA,
      },
      farm: null,
      sites: [],
      units: [],
      events: [],
      carePlan: {
        available: true,
        policyVersion: 'care.mvp1.v1',
        activePlan: null,
        upcomingTasks: [],
      },
      weather: { available: false, alerts: [] },
      safety: {
        available: true,
        policyVersion: 'safety.test.v1',
        windows: [],
        latestCheck: null,
      },
      refs: [],
      limits: {
        maxSites: 20,
        maxUnits: 20,
        maxEventsPerUnit: 5,
        maxEventsTotal: 20,
        eventWindowDays: 30,
        maxWeatherAlerts: 5,
        maxChars: 12_000,
        maxEstimatedTokens: 3_000,
        charsPerToken: 4,
        truncated: false,
      },
      size: { chars: 0, estimatedTokens: 0, truncated: false },
    };
    const adapterProposal = await careAdapter.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho ớt',
      context: adapterContext,
    });
    expect(adapterProposal.available).toBe(true);
    if (!adapterProposal.available) {
      throw new Error('expected adapter proposal');
    }
    expect(adapterProposal.proposal?.tasks).toHaveLength(0);
    expect(adapterProposal.proposal?.summary).toContain('khu vực');
    expect(adapterProposal.draft?.drafts[0]?.entityType).toBe('CARE_PLAN');
    expect(adapterProposal.draft?.drafts[0]?.missingRequired).toContain(
      'target',
    );

    const adapterWithPlan = await careAdapter.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho cải ngọt',
      context: adapterContext,
    });
    expect(adapterWithPlan.available).toBe(true);
    expect(adapterWithPlan.proposal?.tasks).toHaveLength(10);
    expect(adapterWithPlan.proposal?.templateRef).toEqual({
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      version: 1,
    });
    expect(adapterWithPlan.draft?.drafts[0]?.entityType).toBe('CARE_PLAN');
    const adapterBeforePlan = await careAdapter.getActivePlanContext(
      householdA,
      [unitA],
    );
    expect(adapterBeforePlan).toMatchObject({
      available: true,
      activePlan: null,
      upcomingTasks: [],
    });

    await createCarePlan(unitA, 'Lập kế hoạch chăm sóc cho cải ngọt');
    const context = await care.getActivePlanContext(householdA, [unitA]);
    expect(context.available).toBe(true);
    expect(context.activePlan).toMatchObject({
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 1,
      status: 'ACTIVE',
    });
    expect(context.upcomingTasks).toHaveLength(10);
    expect(context.upcomingTasks[0]).toMatchObject({
      unitId: unitA,
      status: 'PENDING',
      dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    const adapterActive = await careAdapter.getActivePlanContext(householdA, [
      unitA,
    ]);
    expect(adapterActive).toMatchObject({
      available: true,
      activePlan: { unitId: unitA, status: 'ACTIVE' },
    });
    expect(adapterActive.upcomingTasks).toHaveLength(10);
  });
});
