import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaClient } from '@prisma/client';
import { expect, vi } from 'vitest';
import { HouseholdService } from '../src/modules/access-household/application/household.service.js';
import { ACCESS_REPOSITORY } from '../src/modules/access-household/domain/household.js';
import { PrismaAccessRepository } from '../src/modules/access-household/infrastructure/prisma-access.repository.js';
import { CarePlanningAdapter } from '../src/modules/assistant/infrastructure/care-planning.adapter.js';
import { CaptureController } from '../src/modules/capture/api/capture.controller.js';
import { CaptureService } from '../src/modules/capture/application/capture.service.js';
import { CAPTURE_REPOSITORY } from '../src/modules/capture/domain/capture.repository.js';
import { PrismaCaptureRepository } from '../src/modules/capture/infrastructure/prisma-capture.repository.js';
import { CareController } from '../src/modules/care-planning/api/care.controller.js';
import { CarePlanningService } from '../src/modules/care-planning/application/care-planning.service.js';
import { CareReminderScheduler } from '../src/modules/care-planning/application/care-reminder.scheduler.js';
import { SEED_CARE_TEMPLATES } from '../src/modules/care-planning/domain/care-template-seed.js';
import { DIAGNOSIS_HEALTH_READ_PORT } from '../src/modules/diagnosis/domain/diagnosis-health.port.js';
import { PrismaDiagnosisHealthReader } from '../src/modules/diagnosis/infrastructure/prisma-diagnosis-health.reader.js';
import { FarmRecordsService } from '../src/modules/farm-records/application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../src/modules/farm-records/infrastructure/prisma-farm-records.repository.js';
import { ProductCatalogService } from '../src/modules/knowledge/application/product-catalog.service.js';
import { ReferenceCatalogService } from '../src/modules/knowledge/application/reference-catalog.service.js';
import { KNOWLEDGE_REPOSITORY } from '../src/modules/knowledge/domain/knowledge.repository.js';
import { PrismaKnowledgeRepository } from '../src/modules/knowledge/infrastructure/prisma-knowledge.repository.js';
import { NotificationsConsumer } from '../src/modules/notifications/application/notifications.consumer.js';
import { NotificationsService } from '../src/modules/notifications/application/notifications.service.js';
import { PushNotificationService } from '../src/modules/notifications/application/push-notification.service.js';
import { NOTIFICATION_REPOSITORY } from '../src/modules/notifications/domain/notification.repository.js';
import { PUSH_SUBSCRIPTION_REPOSITORY } from '../src/modules/notifications/domain/push-subscription.repository.js';
import { PrismaNotificationRepository } from '../src/modules/notifications/infrastructure/prisma-notification.repository.js';
import { PrismaPushSubscriptionRepository } from '../src/modules/notifications/infrastructure/prisma-push-subscription.repository.js';
import { SafetyDecisionService } from '../src/modules/safety-decision/application/safety-decision.service.js';
import { SAFETY_REPOSITORY } from '../src/modules/safety-decision/domain/safety.repository.js';
import { PrismaSafetyRepository } from '../src/modules/safety-decision/infrastructure/prisma-safety.repository.js';
import { INTENT_EXTRACTION_PORT } from '../src/platform/ai-gateway/domain/ai.tokens.js';
import { CLOCK, type Clock } from '../src/shared/clock/clock.js';
import { configureApp } from '../src/shared/config/configure-app.js';
import { PrismaService } from '../src/shared/database/prisma.service.js';
import { uuidv7 } from '../src/shared/id/uuid-v7.js';
import { OutboxDispatcher } from '../src/shared/outbox/outbox.dispatcher.js';
import { OutboxService } from '../src/shared/outbox/outbox.service.js';
import { OutboxHandlers } from '../src/shared/outbox/outbox-handlers.js';
import { integrationDatabaseUrl } from '../src/shared/testing/integration-db.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
export const integrationDbAvailable = Boolean(TEST_DATABASE_URL);

const DEFAULT_NOW = new Date('2026-12-18T03:00:00.000Z'); // 10:00 VN

let raw: PrismaClient;
export let prisma: PrismaService;
export let app: NestFastifyApplication;
let config: ConfigService;
export let outbox: OutboxService;
export let care: CarePlanningService;
export let careAdapter: CarePlanningAdapter;
export let notifications: NotificationsService;
export let households: HouseholdService;
export let scheduler: CareReminderScheduler;
export let dispatcher: OutboxDispatcher;
let handlers: OutboxHandlers;
export let extractionCalls: string[] = [];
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

export function setFakeNow(next: Date): void {
  fakeNow = next;
}

export let run = '';
export let provinceA = '';
export let provinceB = '';
export let communeA = '';
export let communeB = '';
export let accountA = '';
export let householdA = '';
export let siteA = '';
export let unitA = '';
export let accountB = '';
export let householdB = '';
export let siteB = '';
export let unitB = '';
const accountIds: string[] = [];
const householdIds: string[] = [];

export function headers(householdId = householdA, accountId = accountA) {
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

export async function createUnit(
  siteId: string,
  speciesId: string,
  speciesLabel: string,
  startDate: string,
) {
  const id = uuidv7();
  const domain = speciesId.startsWith('LIVESTOCK_')
    ? 'LIVESTOCK'
    : speciesId.startsWith('AQUA_')
      ? 'AQUA'
      : 'CROP';
  await prisma.productionUnit.create({
    data: {
      id,
      siteId,
      domain,
      speciesId,
      speciesLabel,
      catalogStatus: speciesId.startsWith('CROP_')
        ? 'VERIFIED'
        : speciesId.startsWith('LIVESTOCK_') || speciesId.startsWith('AQUA_')
          ? 'VERIFIED'
          : 'UNVERIFIED',
      startDate,
      areaM2: 10,
      ...(domain === 'CROP' ? { plantCount: 20 } : { stockCount: 25 }),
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

export async function startCaptureTurn(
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

export async function confirmCapture(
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

export async function createCarePlan(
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

export async function setupCareIntegration() {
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
      {
        provide: PUSH_SUBSCRIPTION_REPOSITORY,
        useClass: PrismaPushSubscriptionRepository,
      },
      PushNotificationService,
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
  new NotificationsConsumer(handlers, notifications, households).onModuleInit();
  dispatcher = new OutboxDispatcher(prisma, handlers, config);
  await app.get(ReferenceCatalogService).onModuleInit();
  for (const template of SEED_CARE_TEMPLATES) {
    await prisma.careTemplate.upsert({
      where: { id: template.id },
      create: {
        id: template.id,
        code: template.code,
        name: template.name,
        status: template.status,
        version: template.version,
        domain: template.domain,
        scope: template.scope as Prisma.InputJsonValue,
        stages: template.stages as Prisma.InputJsonValue,
        approvedAt: new Date(),
      },
      update: {
        name: template.name,
        status: template.status,
        version: template.version,
        domain: template.domain,
        scope: template.scope as Prisma.InputJsonValue,
        stages: template.stages as Prisma.InputJsonValue,
      },
    });
  }
}

export async function teardownCareIntegration() {
  await app.close();
  await raw.$disconnect();
}

export async function resetCareIntegration() {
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
  await createWeather(provinceA, communeA, fakeNow, ['2026-12-18']);
  await createWeather(provinceB, communeB, fakeNow, ['2026-12-18']);
}

export async function cleanupCareIntegration() {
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
}
