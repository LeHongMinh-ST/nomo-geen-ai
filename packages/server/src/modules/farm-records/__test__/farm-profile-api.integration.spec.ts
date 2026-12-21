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
} from 'vitest';
import { configureApp } from '../../../shared/config/configure-app.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { integrationDatabaseUrl } from '../../../shared/testing/integration-db.js';
import { HouseholdController } from '../../access-household/api/household.controller.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { ACCESS_REPOSITORY } from '../../access-household/domain/household.js';
import { PrismaAccessRepository } from '../../access-household/infrastructure/prisma-access.repository.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { DIAGNOSIS_HEALTH_READ_PORT } from '../../diagnosis/domain/diagnosis-health.port.js';
import { PrismaDiagnosisHealthReader } from '../../diagnosis/infrastructure/prisma-diagnosis-health.reader.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import { FarmRecordsController } from '../api/farm-records.controller.js';
import { FarmRecordsService } from '../application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../infrastructure/prisma-farm-records.repository.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

describeDb('FarmRecords profile API integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let app: NestFastifyApplication;
  let accountA: string;
  let accountB: string;
  let householdA: string;
  let householdB: string;
  let farmA: string;
  let siteA: string;
  let unitA: string;
  let eventA: string;
  let accountIds: string[] = [];
  let householdIds: string[] = [];

  function headers(householdId: string, accountId: string) {
    return {
      'x-test-household': householdId,
      'x-test-account': accountId,
    };
  }

  async function createHousehold(provinceCode: string, communeCode: string) {
    const accountId = uuidv7();
    const householdId = uuidv7();
    accountIds.push(accountId);
    householdIds.push(householdId);
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `farm-profile-${accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: 'Hộ test API',
        provinceCode,
        communeCode,
        // Archived so parallel weather integration location counts stay isolated.
        status: 'ARCHIVED',
      },
    });
    return { accountId, householdId };
  }

  beforeAll(async () => {
    raw = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await raw.$connect();
    prisma = raw as unknown as PrismaService;
    const moduleRef = await Test.createTestingModule({
      controllers: [FarmRecordsController, HouseholdController],
      providers: [
        FarmRecordsService,
        PrismaFarmRecordsRepository,
        HouseholdService,
        { provide: ACCESS_REPOSITORY, useClass: PrismaAccessRepository },
        { provide: PrismaService, useValue: prisma },
        {
          provide: DIAGNOSIS_HEALTH_READ_PORT,
          useClass: PrismaDiagnosisHealthReader,
        },
        {
          provide: CarePlanningService,
          useValue: {
            getActivePlanContext: async () => ({
              available: true,
              activePlan: null,
              upcomingTasks: [],
            }),
          },
        },
        {
          provide: SafetyDecisionService,
          useValue: {
            getLatestSafetyState: async () => ({
              available: true,
              windows: [],
              latestCheck: null,
            }),
          },
        },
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
    accountIds = [];
    householdIds = [];
    const a = await createHousehold('01', '00001');
    const b = await createHousehold('79', '26734');
    accountA = a.accountId;
    householdA = a.householdId;
    accountB = b.accountId;
    householdB = b.householdId;

    farmA = uuidv7();
    siteA = uuidv7();
    unitA = uuidv7();
    eventA = uuidv7();
    await prisma.farm.create({
      data: {
        id: farmA,
        householdId: householdA,
        displayName: 'Vườn A',
        provinceCode: '01',
        communeCode: '00001',
        type: 'GARDEN',
        status: 'ACTIVE',
        isDefault: true,
        areaM2: 100,
        purpose: 'trồng rau',
        soilType: 'đất thịt',
        waterSource: 'nước mưa',
        profileProvenance: [
          {
            path: 'displayName',
            value: 'Vườn A',
            source: 'user_text',
            status: 'confirmed',
          },
        ],
        profileVersion: 1,
        updatedBy: accountA,
      },
    });
    await prisma.site.create({
      data: {
        id: siteA,
        farmId: farmA,
        type: 'LUONG',
        name: 'Luống A',
        areaM2: 20,
        status: 'ACTIVE',
      },
    });
    await prisma.productionUnit.create({
      data: {
        id: unitA,
        siteId: siteA,
        domain: 'CROP',
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'UNVERIFIED',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        areaM2: 10,
        plantCount: 20,
        status: 'ACTIVE',
      },
    });
    await prisma.eventLog.create({
      data: {
        id: eventA,
        householdId: householdA,
        unitId: unitA,
        siteId: siteA,
        eventType: 'WATERING',
        occurredAt: new Date('2026-12-17T01:00:00.000Z'),
        timePrecision: 'DAY',
        source: 'MANUAL',
        payload: { note: 'tưới sáng' },
        createdBy: accountA,
      },
    });
  });

  afterEach(async () => {
    await prisma.eventLog.deleteMany({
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
    await prisma.household.deleteMany({
      where: { id: { in: householdIds } },
    });
    await prisma.account.deleteMany({
      where: { id: { in: accountIds } },
    });
  });

  it('GET profile returns five blocks, sites/units and enforces ownership', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(Object.keys(body).sort()).toEqual(
      ['care', 'farm', 'health', 'plan', 'safety', 'sites'].sort(),
    );
    expect(body.farm).toMatchObject({
      id: farmA,
      displayName: 'Vườn A',
      areaM2: 100,
      soilType: 'đất thịt',
      waterSource: 'nước mưa',
      profileVersion: 1,
      updatedBy: accountA,
      location: { provinceCode: '01', communeCode: '00001' },
    });
    expect(body.farm.profileProvenance).toEqual([
      expect.objectContaining({ path: 'displayName', value: 'Vườn A' }),
    ]);
    expect(body.sites).toHaveLength(1);
    expect(body.sites[0]).toMatchObject({ id: siteA, name: 'Luống A' });
    expect(body.sites[0].units).toHaveLength(1);
    expect(body.sites[0].units[0]).toMatchObject({
      id: unitA,
      catalogStatus: 'UNVERIFIED',
      areaM2: 10,
      plantCount: 20,
    });
    expect(body.care).toHaveLength(1);
    expect(body.care[0]).toMatchObject({ id: eventA, eventType: 'WATERING' });
    expect(body.plan).toMatchObject({
      available: true,
      items: [],
      activePlan: null,
      tasks: [],
    });
    expect(body.health).toMatchObject({
      available: true,
      summary: {
        totalCases: 0,
        recentCaseCount: 0,
        latestCaseId: null,
        latestStatus: null,
        latestAt: null,
        riskLevel: 'NONE',
        warnings: [],
        statusCounts: {
          ANALYZING: 0,
          COMPLETED: 0,
          NEEDS_RETAKE: 0,
          FAILED: 0,
        },
      },
      cases: [],
    });
    expect(body.safety).toMatchObject({
      available: true,
      profile: null,
      items: [],
      windows: [],
      latestCheck: null,
    });

    const other = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdB, accountB),
    });
    expect(other.statusCode).toBe(200);
    expect(other.json()).toMatchObject({
      farm: null,
      sites: [],
      care: [],
      plan: { available: true, items: [], activePlan: null, tasks: [] },
      health: {
        available: true,
        summary: {
          totalCases: 0,
          recentCaseCount: 0,
          latestCaseId: null,
          latestStatus: null,
          riskLevel: 'NONE',
          warnings: [],
        },
        cases: [],
      },
      safety: {
        available: true,
        profile: null,
        items: [],
        windows: [],
        latestCheck: null,
      },
    });
  });

  it('PATCH profile enforces profileVersion, records provenance and requires ACTIVE location', async () => {
    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
      payload: {
        profileVersion: 1,
        areaM2: 150,
        purpose: 'trồng rau sạch',
        soilNotes: 'đất tơi xốp',
        expectedStartAt: '2026-12-20T00:00:00.000Z',
        waterSource: 'giếng khoan',
      },
    });
    expect(patch.statusCode).toBe(200);
    const patched = patch.json();
    expect(patched).toMatchObject({
      id: farmA,
      areaM2: 150,
      purpose: 'trồng rau sạch',
      soilNotes: 'đất tơi xốp',
      waterSource: 'giếng khoan',
      profileVersion: 2,
      updatedBy: accountA,
      location: { provinceCode: '01', communeCode: '00001' },
    });
    expect(patched.expectedStartAt).toBe('2026-12-20T00:00:00.000Z');
    const provenance = patched.profileProvenance as Array<{
      path: string;
      value: unknown;
      source: string;
      status: string;
      updatedBy?: string;
    }>;
    for (const path of ['areaM2', 'purpose', 'soilNotes', 'waterSource']) {
      expect(provenance.find((entry) => entry.path === path)).toMatchObject({
        source: 'user_text',
        status: 'confirmed',
        updatedBy: accountA,
      });
    }
    expect(provenance.find((entry) => entry.path === 'areaM2')?.value).toBe(
      150,
    );

    const stale = await app.inject({
      method: 'PATCH',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
      payload: { profileVersion: 1, areaM2: 999 },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      code: 'PROFILE_VERSION_CONFLICT',
      details: { currentVersion: 2, expectedVersion: 1 },
    });

    const missingLocation = await app.inject({
      method: 'PATCH',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
      payload: {
        profileVersion: 2,
        provinceCode: null,
        communeCode: null,
      },
    });
    expect(missingLocation.statusCode).toBe(400);
    expect(missingLocation.json()).toMatchObject({
      code: 'FARM_LOCATION_REQUIRED',
    });

    const afterRejected = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
    });
    expect(afterRejected.json().farm).toMatchObject({
      areaM2: 150,
      profileVersion: 2,
      location: { provinceCode: '01', communeCode: '00001' },
    });

    const [first, second] = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: '/api/v1/farm-records/profile',
        headers: headers(householdA, accountA),
        payload: { profileVersion: 2, purpose: 'mục đích 1' },
      }),
      app.inject({
        method: 'PATCH',
        url: '/api/v1/farm-records/profile',
        headers: headers(householdA, accountA),
        payload: { profileVersion: 2, purpose: 'mục đích 2' },
      }),
    ]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 409]);
    const afterRace = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
    });
    expect(afterRace.json().farm.profileVersion).toBe(3);

    const otherPatch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdB, accountB),
      payload: { profileVersion: 1, purpose: 'x' },
    });
    expect(otherPatch.statusCode).toBe(404);
    expect(otherPatch.json()).toMatchObject({ code: 'FARM_NOT_FOUND' });
  });

  it('PATCH units resets catalog identity when a VERIFIED unit changes species label', async () => {
    await prisma.productionUnit.update({
      where: { id: unitA },
      data: {
        speciesId: 'CROP_TOMATO',
        speciesLabel: 'Cà chua',
        catalogStatus: 'VERIFIED',
      },
    });
    const renamed = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/units/${unitA}`,
      headers: headers(householdA, accountA),
      payload: { speciesLabel: 'Rau lạ' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({
      speciesLabel: 'Rau lạ',
      speciesId: null,
      catalogStatus: 'UNVERIFIED',
    });

    await prisma.productionUnit.update({
      where: { id: unitA },
      data: {
        speciesId: 'CROP_TOMATO',
        speciesLabel: 'Cà chua',
        catalogStatus: 'VERIFIED',
      },
    });
    const unchanged = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/units/${unitA}`,
      headers: headers(householdA, accountA),
      payload: { speciesLabel: 'Cà chua', areaM2: 12 },
    });
    expect(unchanged.statusCode).toBe(200);
    expect(unchanged.json()).toMatchObject({
      speciesLabel: 'Cà chua',
      speciesId: 'CROP_TOMATO',
      catalogStatus: 'VERIFIED',
      areaM2: 12,
    });

    // Capture bundle unit updates share the same catalog reset rule.
    await prisma.productionUnit.update({
      where: { id: unitA },
      data: {
        speciesId: 'CROP_TOMATO',
        speciesLabel: 'Cà chua',
        catalogStatus: 'VERIFIED',
      },
    });
    const records = app.get(FarmRecordsService);
    await prisma.$transaction((tx) =>
      records.commitCaptureBundle(tx, {
        sessionId: uuidv7(),
        householdId: householdA,
        actorId: accountA,
        source: 'VOICE_CAPTURE',
        location: { provinceCode: '01', communeCode: '00001' },
        drafts: [
          {
            id: uuidv7(),
            entityType: 'PRODUCTION_UNIT',
            operation: 'UPDATE',
            targetId: unitA,
            payload: { speciesLabel: 'Rau lạ' },
            fieldProvenance: [],
          },
        ],
      }),
    );
    const bundled = await prisma.productionUnit.findUniqueOrThrow({
      where: { id: unitA },
    });
    expect(bundled).toMatchObject({
      speciesLabel: 'Rau lạ',
      speciesId: null,
      catalogStatus: 'UNVERIFIED',
    });
  });

  it('PATCH units/sites validates fields, enums, positive numbers and ownership', async () => {
    const forbiddenField = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/units/${unitA}`,
      headers: headers(householdA, accountA),
      payload: { catalogStatus: 'VERIFIED' },
    });
    expect(forbiddenField.statusCode).toBe(400);

    const unitPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/units/${unitA}`,
      headers: headers(householdA, accountA),
      payload: {
        areaM2: 25,
        plantCount: 40,
        purpose: 'ăn tươi',
        status: 'ACTIVE',
      },
    });
    expect(unitPatch.statusCode).toBe(200);
    expect(unitPatch.json()).toMatchObject({
      id: unitA,
      areaM2: 25,
      plantCount: 40,
      purpose: 'ăn tươi',
      catalogStatus: 'UNVERIFIED',
    });

    for (const invalid of [
      { plantCount: 0 },
      { plantCount: 1.5 },
      { areaM2: -2 },
      { status: 'BOGUS' },
    ]) {
      const response = await app.inject({
        method: 'PATCH',
        url: `/api/v1/farm-records/units/${unitA}`,
        headers: headers(householdA, accountA),
        payload: invalid,
      });
      expect(response.statusCode).toBe(400);
    }

    const sitePatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/sites/${siteA}`,
      headers: headers(householdA, accountA),
      payload: { type: 'VUON', name: 'Vườn nhà', areaM2: 30 },
    });
    expect(sitePatch.statusCode).toBe(200);
    expect(sitePatch.json()).toMatchObject({
      id: siteA,
      type: 'VUON',
      name: 'Vườn nhà',
      areaM2: 30,
    });

    const livestockSite = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/sites/${siteA}`,
      headers: headers(householdA, accountA),
      payload: { type: 'CHUONG' },
    });
    expect(livestockSite.statusCode).toBe(200);
    expect(livestockSite.json()).toMatchObject({ type: 'CHUONG' });

    const unsupportedSite = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/sites/${siteA}`,
      headers: headers(householdA, accountA),
      payload: { type: 'KHONG_TON_TAI' },
    });
    expect(unsupportedSite.statusCode).toBe(400);
    expect(unsupportedSite.json()).toMatchObject({
      code: 'VALIDATION_FAILED',
    });

    const invalidArea = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/sites/${siteA}`,
      headers: headers(householdA, accountA),
      payload: { areaM2: 0 },
    });
    expect(invalidArea.statusCode).toBe(400);

    const otherUnit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/units/${unitA}`,
      headers: headers(householdB, accountB),
      payload: { areaM2: 5 },
    });
    expect(otherUnit.statusCode).toBe(404);
    expect(otherUnit.json()).toMatchObject({
      code: 'PRODUCTION_UNIT_NOT_FOUND',
    });

    const otherSite = await app.inject({
      method: 'PATCH',
      url: `/api/v1/farm-records/sites/${siteA}`,
      headers: headers(householdB, accountB),
      payload: { name: 'Chiếm khu vực' },
    });
    expect(otherSite.statusCode).toBe(404);
    expect(otherSite.json()).toMatchObject({ code: 'SITE_NOT_FOUND' });
  });

  it('POST farms rejects ACTIVE farm without location', async () => {
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/farm-records/farms',
      headers: headers(householdA, accountA),
      payload: { displayName: 'Vườn thiếu vị trí' },
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toMatchObject({
      code: 'FARM_LOCATION_REQUIRED',
    });

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/farm-records/farms',
      headers: headers(householdA, accountA),
      payload: {
        displayName: 'Vườn hợp lệ',
        provinceCode: '01',
        communeCode: '00001',
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      displayName: 'Vườn hợp lệ',
      provinceCode: '01',
      communeCode: '00001',
      status: 'ACTIVE',
      isDefault: false,
    });
  });

  it('Household preferences/safety profile persist reminder, quiet hours and safety groups', async () => {
    const prefs = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/preferences',
      headers: headers(householdA, accountA),
      payload: {
        reminderEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '06:00',
      },
    });
    expect(prefs.statusCode).toBe(200);
    expect(prefs.json()).toMatchObject({
      reminderEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:00',
    });

    const invalidHours = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/preferences',
      headers: headers(householdA, accountA),
      payload: { quietHoursStart: '25:00' },
    });
    expect(invalidHours.statusCode).toBe(400);

    const halfHours = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/preferences',
      headers: headers(householdA, accountA),
      payload: { quietHoursStart: '22:00', quietHoursEnd: null },
    });
    expect(halfHours.statusCode).toBe(400);
    expect(halfHours.json()).toMatchObject({ code: 'INVALID_QUIET_HOURS' });

    const safety = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/safety-profile',
      headers: headers(householdA, accountA),
      payload: { safetyProfile: { groups: ['children', 'elderly'] } },
    });
    expect(safety.statusCode).toBe(200);
    expect(safety.json().safetyProfile).toEqual({
      groups: ['children', 'elderly'],
    });

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
    });
    expect(profile.json().safety.profile).toEqual({
      groups: ['children', 'elderly'],
    });

    const cleared = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/safety-profile',
      headers: headers(householdA, accountA),
      payload: { safetyProfile: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().safetyProfile).toBeNull();

    const household = await app.inject({
      method: 'GET',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
    });
    expect(household.json().household).toMatchObject({
      reminderEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:00',
      safetyProfile: null,
    });
  });

  it('GET/PATCH /households/me persists canonical goals/sensitiveGroups and safety reader follows them', async () => {
    const legacy = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/safety-profile',
      headers: headers(householdA, accountA),
      payload: {
        safetyProfile: { groups: ['elderly'], note: 'legacy payload' },
      },
    });
    expect(legacy.statusCode).toBe(200);

    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: {
        goals: ['market_sale', 'safe_produce'],
        sensitiveGroups: ['children', 'pregnant'],
      },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json()).toMatchObject({
      goals: ['market_sale', 'safe_produce'],
      sensitiveGroups: ['children', 'pregnant'],
    });

    const household = await app.inject({
      method: 'GET',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
    });
    expect(household.json().household).toMatchObject({
      goals: ['market_sale', 'safe_produce'],
      sensitiveGroups: ['children', 'pregnant'],
    });

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
    });
    expect(profile.json().safety.profile).toEqual({
      groups: ['children', 'pregnant'],
      note: 'legacy payload',
    });

    const invalidGoal = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: { goals: ['organic'] },
    });
    expect(invalidGoal.statusCode).toBe(400);
    expect(invalidGoal.json()).toMatchObject({
      code: 'INVALID_HOUSEHOLD_GOAL',
    });

    const invalidField = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: { districtCode: '01001' },
    });
    expect(invalidField.statusCode).toBe(400);
    expect(invalidField.json()).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: [expect.objectContaining({ field: 'districtCode' })],
    });
  });

  it('PATCH /households/me validates canonical enum lists and round-trips partial updates', async () => {
    const initial = await app.inject({
      method: 'GET',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
    });
    expect(initial.statusCode).toBe(200);
    expect(initial.json().household).toMatchObject({
      displayName: 'Hộ test API',
      goals: [],
      sensitiveGroups: [],
    });

    const invalidGroup = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: { sensitiveGroups: ['diabetes'] },
    });
    expect(invalidGroup.statusCode).toBe(400);
    expect(invalidGroup.json()).toMatchObject({
      code: 'INVALID_SENSITIVE_GROUP',
    });

    const nonArrayGoal = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: { goals: 'market_sale' },
    });
    expect(nonArrayGoal.statusCode).toBe(400);
    expect(nonArrayGoal.json()).toMatchObject({
      code: 'INVALID_HOUSEHOLD_GOAL',
    });

    const empty = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: {},
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toMatchObject({ code: 'HOUSEHOLD_PROFILE_EMPTY' });

    const oneSidedLocation = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: { provinceCode: '01' },
    });
    expect(oneSidedLocation.statusCode).toBe(400);
    expect(oneSidedLocation.json()).toMatchObject({ code: 'INVALID_LOCATION' });

    const invalidSafetyGroups = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/safety-profile',
      headers: headers(householdA, accountA),
      payload: { safetyProfile: { groups: ['diabetes'] } },
    });
    expect(invalidSafetyGroups.statusCode).toBe(400);
    expect(invalidSafetyGroups.json()).toMatchObject({
      code: 'INVALID_SENSITIVE_GROUP',
    });

    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: {
        displayName: '  Hộ Canonical  ',
        goals: [' MARKET_SALE ', 'market_sale', 'family_food'],
        sensitiveGroups: ['Children', 'pregnant', 'children'],
      },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json()).toMatchObject({
      displayName: 'Hộ Canonical',
      goals: ['market_sale', 'family_food'],
      sensitiveGroups: ['children', 'pregnant'],
    });

    const syncedSafety = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/safety-profile',
      headers: headers(householdA, accountA),
      payload: { safetyProfile: { groups: ['Elderly', 'elderly'], note: 'x' } },
    });
    expect(syncedSafety.statusCode).toBe(200);
    expect(syncedSafety.json()).toMatchObject({
      sensitiveGroups: ['elderly'],
      safetyProfile: { groups: ['elderly'], note: 'x' },
    });

    const fetched = await app.inject({
      method: 'GET',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().household).toMatchObject({
      displayName: 'Hộ Canonical',
      goals: ['market_sale', 'family_food'],
      sensitiveGroups: ['elderly'],
    });

    const cleared = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
      payload: { goals: [], sensitiveGroups: [] },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({
      goals: [],
      sensitiveGroups: [],
    });
  });

  it('PATCH /households/me/profile and /location keep legacy normalization and round-trip via GET', async () => {
    const profile = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/profile',
      headers: headers(householdA, accountA),
      payload: { displayName: '  Lê Văn B  ' },
    });
    expect(profile.statusCode).toBe(200);
    expect(profile.json().displayName).toBe('Lê Văn B');

    const blankName = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/profile',
      headers: headers(householdA, accountA),
      payload: { displayName: '   ' },
    });
    expect(blankName.statusCode).toBe(400);
    expect(blankName.json()).toMatchObject({ code: 'INVALID_DISPLAY_NAME' });

    const longName = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/profile',
      headers: headers(householdA, accountA),
      payload: { displayName: 'x'.repeat(161) },
    });
    expect(longName.statusCode).toBe(400);

    const location = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/location',
      headers: headers(householdA, accountA),
      payload: { provinceCode: ' 79 ', communeCode: ' 26743 ' },
    });
    expect(location.statusCode).toBe(200);
    expect(location.json()).toMatchObject({
      provinceCode: '79',
      communeCode: '26743',
    });

    const badLocation = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/location',
      headers: headers(householdA, accountA),
      payload: { provinceCode: '7', communeCode: '26743' },
    });
    expect(badLocation.statusCode).toBe(400);
    expect(badLocation.json()).toMatchObject({ code: 'INVALID_LOCATION' });

    const district = await app.inject({
      method: 'PATCH',
      url: '/api/v1/households/me/location',
      headers: headers(householdA, accountA),
      payload: {
        provinceCode: '01',
        communeCode: '00004',
        districtCode: '01001',
      },
    });
    expect(district.statusCode).toBe(400);
    expect(district.json()).toMatchObject({ code: 'VALIDATION_FAILED' });

    const fetched = await app.inject({
      method: 'GET',
      url: '/api/v1/households/me',
      headers: headers(householdA, accountA),
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().household).toMatchObject({
      displayName: 'Lê Văn B',
      provinceCode: '79',
      communeCode: '26743',
      goals: [],
      sensitiveGroups: [],
    });
  });
});
