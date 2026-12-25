import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import type {
  IntentExtractionPort,
  LlmAnswerInput,
  LlmPort,
  ToolPlannerPort,
} from '../../../../platform/ai-gateway/domain/ai.ports.js';
import { LocalAiProvider } from '../../../../platform/ai-gateway/infrastructure/local-ai.provider.js';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import type {
  CarePlanContext,
  SafetyContextSnapshot,
} from '../../../../shared/context/context-snapshot.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import {
  DomainError,
  serviceUnavailable,
} from '../../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import {
  addDaysToDateString,
  toVietnamDateString,
} from '../../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../../access-household/application/household.service.js';
import { PrismaAccessRepository } from '../../../access-household/infrastructure/prisma-access.repository.js';
import { AdvisoryService } from '../../../advisory/application/advisory.service.js';
import { PrismaAdvisoryRepository } from '../../../advisory/infrastructure/prisma-advisory.repository.js';
import { CaptureService } from '../../../capture/application/capture.service.js';
import { PrismaCaptureRepository } from '../../../capture/infrastructure/prisma-capture.repository.js';
import { CarePlanningService } from '../../../care-planning/application/care-planning.service.js';
import { PrismaDiagnosisHealthReader } from '../../../diagnosis/infrastructure/prisma-diagnosis-health.reader.js';
import { FarmRecordsService } from '../../../farm-records/application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../../../farm-records/infrastructure/prisma-farm-records.repository.js';
import { KnowledgeService } from '../../../knowledge/application/knowledge.service.js';
import { PestDiseaseService } from '../../../knowledge/application/pest-disease.service.js';
import { ProductCatalogService } from '../../../knowledge/application/product-catalog.service.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import type {
  KnowledgeSearchPort,
  KnowledgeSearchResult,
} from '../../../knowledge/domain/knowledge-search.port.js';
import { PrismaKnowledgeRepository } from '../../../knowledge/infrastructure/prisma-knowledge.repository.js';
import { SafetyDecisionService } from '../../../safety-decision/application/safety-decision.service.js';
import type {
  SafetyDecisionPort,
  SafetyEvaluation,
  SafetyEvaluationQuery,
} from '../../../safety-decision/domain/safety-decision.port.js';
import { PrismaSafetyRepository } from '../../../safety-decision/infrastructure/prisma-safety.repository.js';
import { SafetyDecisionAdapter } from '../../../safety-decision/infrastructure/safety-decision.adapter.js';
import type {
  CarePlanningPort,
  CarePlanningRequest,
  CarePlanningResult,
} from '../../domain/care-planning.port.js';
import { AssistantService } from '../assistant.service.js';
import { ContextBuilder } from '../context-builder.service.js';
import { SessionContextService } from '../session-context.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
const ASSISTANT_NOW = new Date('2026-12-18T03:00:00.000Z');
const TEST_CLOCK = { now: () => ASSISTANT_NOW };

interface Harness {
  prisma: PrismaService;
  assistant: AssistantService;
  advisory: AdvisoryService;
  capture: CaptureService;
  households: HouseholdService;
  extractSpy: Mock;
  llmSpy: Mock;
  carePlanning: {
    proposePlan: Mock;
    getActivePlanContext: Mock;
  };
  safety: {
    evaluatePreHarvest: Mock;
    getLatestSafetyState: Mock;
  };
  search: { search: Mock };
  llmInputs: LlmAnswerInput[];
  setSafetyEvaluation: (value: SafetyEvaluation) => void;
  setCarePlanResult: (value: CarePlanningResult) => void;
  setCarePlanContext: (value: CarePlanContext) => void;
}

function createHarness(
  prisma: PrismaService,
  planner?: ToolPlannerPort,
): Harness {
  const households = new HouseholdService(new PrismaAccessRepository(prisma));
  const advisoryRepo = new PrismaAdvisoryRepository(prisma);
  const catalog = new ReferenceCatalogService(
    new PrismaKnowledgeRepository(prisma),
  );
  const localProvider = new LocalAiProvider(new ConfigService({}));
  const extractSpy = vi.fn((text: string) => localProvider.extract(text));
  const ai: IntentExtractionPort = {
    extract: extractSpy as IntentExtractionPort['extract'],
  };
  const llmInputs: LlmAnswerInput[] = [];
  const llmSpy = vi.fn(async (input: LlmAnswerInput) => {
    llmInputs.push(input);
    return {
      conclusion: 'Theo tri thức đã duyệt về cải ngọt.',
      steps: ['Kiểm tra mặt dưới lá.'],
      citedKnowledgeIds: ['kb-1'],
      modelVersion: 'test-llm',
      promptVersion: 'test-prompt.v1',
      provider: 'test',
    };
  });
  const llm: LlmPort = {
    generateAnswer: llmSpy as unknown as LlmPort['generateAnswer'],
  };
  const searchResult: KnowledgeSearchResult = {
    chunks: [
      {
        chunkId: 'chunk-1',
        knowledgeItemId: 'kb-1',
        version: 1,
        title: 'Phòng trừ sâu tơ trên cải',
        summary: 'Bắt sâu thủ công và theo dõi.',
        excerpt: 'Kiểm tra mặt dưới lá và bắt sâu thủ công.',
        kind: 'PEST_DISEASE',
      },
    ],
    kbVersion: 'kb-1@1',
    retrievalMode: 'lexical',
  };
  const searchSpy = vi.fn(async () => searchResult);
  const search: KnowledgeSearchPort = {
    search: searchSpy as unknown as KnowledgeSearchPort['search'],
  };
  const knowledge = {
    recordNoAnswer: vi.fn(async () => undefined),
  } as unknown as KnowledgeService;

  let safetyEvaluation: SafetyEvaluation = {
    available: false,
    verdict: null,
    dataCompleteness: 'MISSING',
    reasonCodes: ['SAFETY_MODULE_UNAVAILABLE'],
    evidenceRefs: [],
    policyVersion: 'safety.test.v1',
  };
  const safetyContext: SafetyContextSnapshot = {
    available: false,
    reason: 'SAFETY_MODULE_UNAVAILABLE',
    policyVersion: 'safety.not-available.v1',
    windows: [],
    latestCheck: null,
  };
  const safety = {
    evaluatePreHarvest: vi.fn(
      async (_query: SafetyEvaluationQuery) => safetyEvaluation,
    ),
    getLatestSafetyState: vi.fn(async () => safetyContext),
  };

  let careResult: CarePlanningResult = {
    available: false,
    reason: 'CARE_PLANNING_UNAVAILABLE',
  };
  let careContext: CarePlanContext = {
    available: false,
    reason: 'CARE_PLANNING_UNAVAILABLE',
    policyVersion: 'care.not-available.v1',
    activePlan: null,
    upcomingTasks: [],
  };
  const carePlanning = {
    proposePlan: vi.fn(async (_input: CarePlanningRequest) => careResult),
    getActivePlanContext: vi.fn(async () => careContext),
  };

  const advisory = new AdvisoryService(
    advisoryRepo,
    households,
    knowledge,
    search,
    catalog,
    llm,
    safety as unknown as SafetyDecisionPort,
  );
  const captureRepo = new PrismaCaptureRepository(prisma);
  const outbox = {
    add: vi.fn(async () => undefined),
  } as unknown as OutboxService;
  const carePlanningService = new CarePlanningService(
    prisma,
    outbox,
    households,
    TEST_CLOCK,
  );
  const knowledgeRepo = new PrismaKnowledgeRepository(prisma);
  const productCatalog = new ProductCatalogService(knowledgeRepo);
  const safetyService = new SafetyDecisionService(
    new PrismaSafetyRepository(prisma),
    productCatalog,
    TEST_CLOCK,
  );
  const records = new FarmRecordsService(
    new PrismaFarmRecordsRepository(prisma),
    new PrismaDiagnosisHealthReader(prisma),
    carePlanningService,
    safetyService,
  );
  const capture = new CaptureService(
    captureRepo,
    prisma,
    outbox,
    new ConfigService({ CAPTURE_SESSION_TTL_MINUTES: 60 }),
    ai,
    catalog,
    households,
    records,
    carePlanningService,
    productCatalog,
    safetyService,
  );
  const contextBuilder = new ContextBuilder(
    prisma,
    carePlanning as unknown as CarePlanningPort,
    safety as unknown as SafetyDecisionPort,
    TEST_CLOCK,
  );
  const assistant = new AssistantService(
    advisoryRepo,
    households,
    advisory,
    capture,
    contextBuilder,
    ai,
    safety as unknown as SafetyDecisionPort,
    carePlanning as unknown as CarePlanningPort,
    new SessionContextService(
      advisoryRepo,
      new PrismaDiagnosisHealthReader(prisma),
      new PestDiseaseService(knowledgeRepo),
      catalog,
    ),
    planner,
    prisma,
  );

  return {
    prisma,
    assistant,
    advisory,
    capture,
    households,
    extractSpy,
    llmSpy,
    carePlanning,
    safety,
    search: { search: searchSpy },
    llmInputs,
    setSafetyEvaluation: (value) => {
      safetyEvaluation = value;
    },
    setCarePlanResult: (value) => {
      careResult = value;
    },
    setCarePlanContext: (value) => {
      careContext = value;
    },
  };
}

describeDb('Unified Assistant API + ContextBuilder integration', () => {
  let rawClient: PrismaClient;
  let prisma: PrismaService;
  let harness: Harness;
  let catalog: ReferenceCatalogService;

  const created = {
    accounts: [] as string[],
    households: [] as string[],
    conversations: [] as string[],
    captureSessions: [] as string[],
    events: [] as string[],
    weatherSnapshots: [] as string[],
    weatherAlerts: [] as string[],
  };

  beforeAll(async () => {
    rawClient = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await rawClient.$connect();
    prisma = rawClient as unknown as PrismaService;
    catalog = new ReferenceCatalogService(
      new PrismaKnowledgeRepository(prisma),
    );
    await catalog.ensureDefaultCatalog();
  });

  afterAll(async () => {
    await rawClient.$disconnect();
  });

  beforeEach(() => {
    harness = createHarness(prisma);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (created.conversations.length > 0) {
      await prisma.conversationMessage.deleteMany({
        where: { conversationId: { in: created.conversations } },
      });
    }
    if (created.households.length > 0) {
      await prisma.aiCallLog.deleteMany({
        where: { householdId: { in: created.households } },
      });
      await prisma.aiAnswerLog.deleteMany({
        where: { householdId: { in: created.households } },
      });
      await prisma.conversation.deleteMany({
        where: { householdId: { in: created.households } },
      });
      await prisma.captureTurn.deleteMany({
        where: { session: { householdId: { in: created.households } } },
      });
      await prisma.entityDraft.deleteMany({
        where: { session: { householdId: { in: created.households } } },
      });
      await prisma.captureCommit.deleteMany({
        where: { householdId: { in: created.households } },
      });
      await prisma.captureSession.deleteMany({
        where: { householdId: { in: created.households } },
      });
      await prisma.eventLog.deleteMany({
        where: { householdId: { in: created.households } },
      });
      await prisma.productionUnit.deleteMany({
        where: { site: { farm: { householdId: { in: created.households } } } },
      });
      await prisma.site.deleteMany({
        where: { farm: { householdId: { in: created.households } } },
      });
      await prisma.farm.deleteMany({
        where: { householdId: { in: created.households } },
      });
      await prisma.weatherSnapshot.deleteMany({
        where: { id: { in: created.weatherSnapshots } },
      });
      if (created.weatherAlerts.length > 0) {
        await prisma.weatherAlert.deleteMany({
          where: { id: { in: created.weatherAlerts } },
        });
      }
      await prisma.household.deleteMany({
        where: { id: { in: created.households } },
      });
      await prisma.account.deleteMany({
        where: { id: { in: created.accounts } },
      });
    }
    created.accounts = [];
    created.households = [];
    created.conversations = [];
    created.captureSessions = [];
    created.events = [];
    created.weatherSnapshots = [];
    created.weatherAlerts = [];
  });

  async function seedHousehold(input: {
    displayName: string;
    provinceCode?: string;
    communeCode?: string;
    goals?: string[];
    sensitiveGroups?: string[];
  }) {
    const accountId = uuidv7();
    const householdId = uuidv7();
    const suffix = uuidv7().replace(/-/g, '').slice(-6).toUpperCase();
    const provinceCode = input.provinceCode ?? `P${suffix}`;
    const communeCode = input.communeCode ?? `C${suffix}`;
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `test-${accountId}@local`,
        passwordHash: 'not-used',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: input.displayName,
        // Unique locations keep weather snapshots isolated from seeded data.
        provinceCode,
        communeCode,
        goals: input.goals ?? [],
        sensitiveGroups: input.sensitiveGroups ?? [],
        // Archived so parallel weather integration location counts stay isolated.
        status: 'ARCHIVED',
      },
    });
    created.accounts.push(accountId);
    created.households.push(householdId);
    return {
      accountId,
      householdId,
      provinceCode,
      communeCode,
      actor: {
        accountId,
        householdId,
        role: 'USER' as const,
        sessionId: uuidv7(),
      },
    };
  }

  async function seedGarden(householdId: string) {
    const farmId = uuidv7();
    const siteId = uuidv7();
    const unitId = uuidv7();
    const eventId = uuidv7();
    const snapshotId = uuidv7();
    const account = await prisma.household.findUniqueOrThrow({
      where: { id: householdId },
    });
    await prisma.farm.create({
      data: {
        id: farmId,
        householdId,
        displayName: 'Vườn nhà A',
        type: 'GARDEN',
        isDefault: true,
        provinceCode: account.provinceCode,
        communeCode: account.communeCode,
        areaM2: 25,
        purpose: 'trồng rau',
        soilType: 'đất thịt',
        waterSource: 'giếng khoan',
        profileVersion: 3,
      },
    });
    await prisma.site.create({
      data: {
        id: siteId,
        farmId,
        type: 'LUONG',
        name: 'Luống cải',
        areaM2: 12,
      },
    });
    await prisma.productionUnit.create({
      data: {
        id: unitId,
        siteId,
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'VERIFIED',
        startDate: new Date('2026-12-01T00:00:00Z'),
        status: 'ACTIVE',
        areaM2: 12,
        plantCount: 20,
      },
    });
    await prisma.eventLog.create({
      data: {
        id: eventId,
        householdId,
        unitId,
        siteId,
        eventType: 'WATERING',
        occurredAt: new Date(ASSISTANT_NOW.getTime() - 30 * 60 * 1000),
        timePrecision: 'DAY',
        source: 'MANUAL',
        payload: { note: 'Tưới nước luống cải' },
        createdBy: account.ownerAccountId,
      },
    });
    await prisma.weatherSnapshot.create({
      data: {
        id: snapshotId,
        provinceCode: account.provinceCode,
        communeCode: account.communeCode,
        observedAt: new Date('2026-12-18T00:00:00Z'),
        validFrom: new Date('2026-12-18T00:00:00Z'),
        validUntil: new Date('2026-12-18T23:00:00Z'),
        current: { temperatureC: 24, humidity: 80 },
        source: 'test-weather',
        fetchedAt: new Date('2026-12-18T00:30:00Z'),
      },
    });
    created.events.push(eventId);
    created.weatherSnapshots.push(snapshotId);
    const alertId = uuidv7();
    created.weatherAlerts.push(alertId);
    await prisma.weatherAlert.create({
      data: {
        id: alertId,
        provinceCodes: [account.provinceCode],
        communeCodes: [account.communeCode],
        type: 'HEAVY_RAIN',
        severity: 'WARNING',
        title: 'Mưa lớn thử nghiệm context',
        message: 'Mưa lớn khu vực thử nghiệm context.',
        validFrom: new Date(ASSISTANT_NOW.getTime() - 60_000),
        validTo: new Date(ASSISTANT_NOW.getTime() + 24 * 60 * 60 * 1000),
        source: 'test-weather',
        externalAlertId: `context-alert-${householdId}`,
        status: 'ACTIVE',
      },
    });
    return { farmId, siteId, unitId, eventId, snapshotId };
  }

  it('ANSWER passes bounded household context and never leaks another household', async () => {
    const a = await seedHousehold({
      displayName: 'Hộ A',
      goals: ['family_food', 'safe_produce'],
      sensitiveGroups: ['children', 'elderly'],
    });
    const b = await seedHousehold({
      displayName: 'Hộ B bí mật',
      provinceCode: '79',
      communeCode: '26743',
    });
    const gardenA = await seedGarden(a.householdId);
    const gardenB = await seedGarden(b.householdId);
    const extraEventIds: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      const id = uuidv7();
      await prisma.eventLog.create({
        data: {
          id,
          householdId: a.householdId,
          unitId: gardenA.unitId,
          siteId: gardenA.siteId,
          eventType: 'WATERING',
          occurredAt: new Date(
            ASSISTANT_NOW.getTime() - (i + 1) * 60 * 60 * 1000,
          ),
          timePrecision: 'DAY',
          source: 'MANUAL',
          payload: { note: `Tưới lần ${i}` },
          createdBy: a.accountId,
        },
      });
      extraEventIds.push(id);
      created.events.push(id);
    }
    const oldEventId = uuidv7();
    await prisma.eventLog.create({
      data: {
        id: oldEventId,
        householdId: a.householdId,
        unitId: gardenA.unitId,
        siteId: gardenA.siteId,
        eventType: 'WATERING',
        occurredAt: new Date(
          ASSISTANT_NOW.getTime() - 45 * 24 * 60 * 60 * 1000,
        ),
        timePrecision: 'DAY',
        source: 'MANUAL',
        payload: { note: 'Tưới cũ' },
        createdBy: a.accountId,
      },
    });
    created.events.push(oldEventId);
    harness.setCarePlanContext({
      available: true,
      policyVersion: 'care.test.v1',
      activePlan: {
        id: 'plan-a',
        unitId: gardenA.unitId,
        status: 'ACTIVE',
        templateVersion: 2,
      },
      upcomingTasks: [
        {
          id: 'task-a',
          planId: 'plan-a',
          unitId: gardenA.unitId,
          title: 'Tưới nước',
          dueDate: '2026-12-19',
          status: 'PENDING',
        },
      ],
    });
    harness.safety.getLatestSafetyState.mockResolvedValue({
      available: true,
      policyVersion: 'safety.test.v1',
      windows: [
        {
          id: 'window-a',
          unitId: gardenA.unitId,
          safeFrom: '2026-12-25T00:00:00.000Z',
          status: 'ACTIVE',
        },
      ],
      latestCheck: {
        id: 'check-a',
        checkType: 'PRE_HARVEST',
        verdict: 'B',
        dataCompleteness: 'PARTIAL',
        reasonCodes: ['NO_WITHHOLD_DATA'],
        createdAt: '2026-12-18T00:00:00.000Z',
      },
    });

    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });
    expect(response.kind).toBe('ANSWER');
    expect(response.conversationId).toBeTruthy();
    expect(response.messageId).toBeTruthy();
    expect(response.answerId).toBeTruthy();
    expect(response.answer?.answerKind).toBe('GROUNDED');
    expect(response.answer?.citations).toHaveLength(1);
    expect(response.policyVersion).toBe('assistant.mvp1.1');

    expect(harness.llmSpy).toHaveBeenCalledTimes(1);
    const context = harness.llmInputs[0]?.context as Record<string, unknown>;
    // The model gets the allow-listed view only: no ids, household fields or profile internals.
    expect(context).not.toHaveProperty('version');
    expect(context).not.toHaveProperty('household');
    expect(context).not.toHaveProperty('refs');
    expect(context).not.toHaveProperty('limits');
    expect(context).not.toHaveProperty('safety');
    const farm = context.farm as Record<string, unknown>;
    expect(farm).toMatchObject({
      areaM2: 25,
      purpose: 'trồng rau',
      soilType: 'đất thịt',
      waterSource: 'giếng khoan',
    });
    expect(farm).not.toHaveProperty('id');
    expect(farm).not.toHaveProperty('displayName');
    expect(farm).not.toHaveProperty('profileVersion');
    const units = context.units as Array<Record<string, unknown>>;
    expect(units).toContainEqual(
      expect.objectContaining({
        name: 'Cải ngọt',
        siteName: 'Luống cải',
        areaM2: 12,
        plantCount: 20,
        status: 'ACTIVE',
      }),
    );
    expect(units.every((unit) => !('id' in unit))).toBe(true);
    const events = context.events as Array<Record<string, unknown>>;
    expect(events).toHaveLength(5);
    expect(
      events.every((event) => event.unitName === 'Cải ngọt - Luống cải'),
    ).toBe(true);
    expect(events.every((event) => !('id' in event))).toBe(true);
    const weather = context.weather as Record<string, unknown>;
    expect(weather.available).toBe(true);
    expect(weather.impacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'HEAVY_RAIN.GENERIC',
          unitName: null,
        }),
        expect.objectContaining({
          code: 'HEAVY_RAIN.CROP.LEAFY',
          unitName: 'Cải ngọt - Luống cải',
        }),
      ]),
    );
    expect(weather).not.toHaveProperty('snapshotId');
    expect(weather).not.toHaveProperty('impactPolicyVersion');
    const tasks = context.upcomingTasks as Array<Record<string, unknown>>;
    expect(tasks[0]).toMatchObject({
      title: 'Tưới nước',
      dueDate: '2026-12-19',
      status: 'PENDING',
      unitName: 'Cải ngọt - Luống cải',
    });
    const serialized = JSON.stringify(context);
    expect(serialized).not.toContain(a.householdId);
    expect(serialized).not.toContain('Hộ A');
    expect(serialized).not.toContain(a.provinceCode);
    expect(serialized).not.toContain(a.communeCode);
    expect(serialized).not.toContain(gardenA.farmId);
    expect(serialized).not.toContain(gardenA.unitId);
    expect(serialized).not.toContain(b.householdId);
    expect(serialized).not.toContain('Hộ B bí mật');
    expect(serialized).not.toContain(gardenB.farmId);
    expect(serialized).not.toContain(gardenB.unitId);
    expect(serialized).not.toContain(gardenB.eventId);
    expect(serialized).not.toContain(gardenB.snapshotId);
    expect(harness.carePlanning.getActivePlanContext).toHaveBeenCalledWith(
      a.householdId,
      expect.any(Array),
    );
    expect(harness.safety.getLatestSafetyState).toHaveBeenCalledWith(
      a.householdId,
      expect.any(Array),
    );

    const cross = await harness.assistant.sendMessage(a.actor, {
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
      screenContext: {
        farmId: gardenB.farmId,
        siteId: gardenB.siteId,
        unitId: gardenB.unitId,
      },
    });
    expect(cross.kind).toBe('ANSWER');
    const crossContext = harness.llmInputs.at(-1)?.context as Record<
      string,
      unknown
    >;
    expect((crossContext.farm as Record<string, unknown>).areaM2).toBe(25);
    expect(JSON.stringify(crossContext)).not.toContain(gardenB.farmId);
    expect(JSON.stringify(crossContext)).not.toContain(gardenB.unitId);
    expect(JSON.stringify(crossContext)).not.toContain(b.householdId);
  });

  it('answers current household profile data questions and never re-asks an existing location', async () => {
    const a = await seedHousehold({
      displayName: 'Hộ Hồ Sơ',
      provinceCode: '79',
      communeCode: '26743',
      goals: ['family_food', 'safe_produce'],
      sensitiveGroups: ['children', 'elderly'],
    });

    const goals = await harness.assistant.sendMessage(a.actor, {
      text: 'Mục tiêu của tôi là gì?',
    });
    expect(goals.kind).toBe('ANSWER');
    expect(goals.answer?.answerKind).toBe('GROUNDED');
    expect(goals.answer?.text).toMatch(/tự cung tự cấp|sản xuất an toàn/i);
    expect(harness.extractSpy).toHaveBeenCalledTimes(1);

    const groups = await harness.assistant.sendMessage(a.actor, {
      text: 'Nhà tôi có trẻ nhỏ không?',
    });
    expect(groups.kind).toBe('ANSWER');
    expect(groups.answer?.answerKind).toBe('GROUNDED');
    expect(groups.answer?.text).toMatch(/trẻ nhỏ|người cao tuổi/i);

    const location = await harness.assistant.sendMessage(a.actor, {
      text: 'Tôi ở đâu?',
    });
    expect(location.kind).toBe('ANSWER');
    expect(location.answer?.answerKind).toBe('GROUNDED');
    expect(location.answer?.text).toContain('26743');
    expect(location.answer?.text).toContain('79');

    const started = await harness.assistant.sendMessage(a.actor, {
      text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
    });
    expect(started.kind).toBe('CLARIFY');
    expect(started.clarification?.question).toMatch(
      /trồng cây gì hoặc nuôi con gì/i,
    );
    expect(started.clarification?.question).not.toMatch(
      /tỉnh\/thành|xã\/phường/i,
    );
    const session = await prisma.captureSession.findUniqueOrThrow({
      where: { id: started.captureSessionId as string },
    });
    expect(session.conversationId).toBe(started.conversationId);
    const draft = await prisma.entityDraft.findFirst({
      where: { sessionId: session.id, entityType: 'HOUSEHOLD_PROFILE' },
    });
    expect(draft?.payload).toMatchObject({
      provinceCode: '79',
      communeCode: '26743',
    });
    expect(await businessCounts(prisma, a.householdId)).toMatchObject({
      farms: 0,
      sites: 0,
      units: 0,
      events: 0,
    });
  });

  it('CLARIFY is returned for an uncertain message and persisted once', async () => {
    const a = await seedHousehold({ displayName: 'Hộ C' });
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'ừm',
    });
    expect(response.kind).toBe('CLARIFY');
    expect(response.conversationId).toBeTruthy();
    expect(response.clarification?.question).toBeTruthy();
    expect(response.clarification?.options.length).toBeGreaterThan(0);
    expect(response.messageId).toBeTruthy();
    const messages = await prisma.conversationMessage.findMany({
      where: { conversationId: response.conversationId },
      orderBy: { createdAt: 'asc' },
    });
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('USER');
    expect(messages[1]?.role).toBe('ASSISTANT');
  });

  it('PROPOSAL creates a conversation-linked capture session, writes no business rows until confirm, and extracts once', async () => {
    const a = await seedHousehold({ displayName: 'Hộ D' });
    const before = await businessCounts(prisma, a.householdId);
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'Hôm nay trồng 1 luống cải ngọt diện tích 10 m2',
    });
    expect(response.kind).toBe('PROPOSAL');
    expect(response.captureSessionId).toBeTruthy();
    expect(response.draftVersion).toBeGreaterThanOrEqual(1);
    expect(harness.extractSpy).toHaveBeenCalledTimes(1);

    const session = await prisma.captureSession.findUniqueOrThrow({
      where: { id: response.captureSessionId as string },
    });
    expect(session.conversationId).toBe(response.conversationId);
    expect(session.state).toBe('CONFIRMING');
    expect(await businessCounts(prisma, a.householdId)).toEqual(before);

    const turns = await prisma.captureTurn.findMany({
      where: { sessionId: session.id },
    });
    expect(turns.some((turn) => turn.role === 'USER')).toBe(false);
    created.captureSessions.push(session.id);

    const reloaded = await harness.advisory.getConversation(
      a.householdId,
      response.conversationId,
    );
    expect(reloaded.messages).toHaveLength(2);
    const assistantMessage = reloaded.messages.find(
      (message) => message.role === 'ASSISTANT',
    );
    expect(
      (
        assistantMessage?.metadata as {
          assistantResponse?: { kind?: string };
        } | null
      )?.assistantResponse?.kind,
    ).toBe('PROPOSAL');

    const commit = await harness.capture.confirm(a.actor, session.id, {
      draftVersion: response.draftVersion as number,
      idempotencyKey: `idem-${session.id}`,
    });
    expect(commit.status).toBe('COMMITTED');
    const after = await businessCounts(prisma, a.householdId);
    expect(after.farms).toBe(before.farms + 1);
    expect(after.sites).toBe(before.sites + 1);
    expect(after.units).toBe(before.units + 1);
    expect(after.events).toBe(before.events + 1);

    const reloadedAfter = await harness.advisory.getConversation(
      a.householdId,
      response.conversationId,
    );
    expect(reloadedAfter.messages).toHaveLength(2);
  });

  it('rau cải request uses declared profile and proposes a care plan when CarePlanning is available, with safe fallback when not', async () => {
    const a = await seedHousehold({ displayName: 'Hộ E' });
    const farmId = uuidv7();
    const householdA = await prisma.household.findUniqueOrThrow({
      where: { id: a.householdId },
    });
    await prisma.farm.create({
      data: {
        id: farmId,
        householdId: a.householdId,
        displayName: 'Vườn rau nhà E',
        type: 'GARDEN',
        isDefault: true,
        provinceCode: householdA.provinceCode,
        communeCode: householdA.communeCode,
      },
    });
    const siteId = uuidv7();
    await prisma.site.create({
      data: { id: siteId, farmId, type: 'LUONG', name: 'Luống 1' },
    });
    await prisma.productionUnit.create({
      data: {
        id: uuidv7(),
        siteId,
        speciesId: 'CROP_GENERIC_LEAFY',
        speciesLabel: 'Rau cải',
        catalogStatus: 'VERIFIED',
        startDate: new Date('2026-12-25T00:00:00Z'),
        status: 'ACTIVE',
      },
    });
    harness.setCarePlanResult({
      available: true,
      proposal: {
        summary: 'Đề xuất kế hoạch chăm sóc rau cải 14 ngày.',
        tasks: [{ title: 'Tưới nước', offsetDays: 0 }],
      },
      draft: { drafts: makePlantingDrafts() },
    });
    const beforeUnits = await prisma.productionUnit.count({
      where: { site: { farm: { householdId: a.householdId } } },
    });
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'Tôi muốn bắt đầu trồng rau cải, nên làm thế nào?',
    });
    expect(response.kind).toBe('PROPOSAL');
    expect(response.captureSessionId).toBeTruthy();
    expect(response.draftVersion).toBe(1);
    expect(response.answer?.text).toContain('Đề xuất kế hoạch');
    expect(harness.extractSpy).toHaveBeenCalledTimes(1);
    const proposalCall = harness.carePlanning.proposePlan.mock.calls[0]?.[0] as
      | CarePlanningRequest
      | undefined;
    expect(proposalCall?.context.farm?.id).toBe(farmId);
    expect(proposalCall?.context.household.householdId).toBe(a.householdId);
    expect(
      await prisma.productionUnit.count({
        where: { site: { farm: { householdId: a.householdId } } },
      }),
    ).toBe(beforeUnits);
    created.captureSessions.push(response.captureSessionId as string);

    harness.setCarePlanResult({
      available: false,
      reason: 'CARE_PLANNING_UNAVAILABLE',
    });
    const fallback = await harness.assistant.sendMessage(a.actor, {
      text: 'Tôi muốn bắt đầu trồng rau cải, nên làm thế nào?',
    });
    expect(['ANSWER', 'CLARIFY']).toContain(fallback.kind);
    expect(fallback.captureSessionId).toBeUndefined();
    expect(fallback.policyVersion).toBeTruthy();
  });

  it('spray-then-harvest question is not regex-refused and follows SafetyDecision without concluding safe on missing data', async () => {
    const a = await seedHousehold({ displayName: 'Hộ F' });
    harness.setSafetyEvaluation({
      available: true,
      verdict: null,
      dataCompleteness: 'MISSING',
      reasonCodes: ['NO_RECORDED_APPLICATION'],
      evidenceRefs: [],
      policyVersion: 'safety.test.v2',
      message: 'Chưa có bản ghi phun thuốc đã xác nhận.',
    });
    const missing = await harness.assistant.sendMessage(a.actor, {
      text: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    });
    expect(missing.kind).toBe('CLARIFY');
    expect(missing.blockedReason).toBe('SAFETY_DATA_INCOMPLETE');
    expect(missing.clarification?.question).toContain('Chưa có');
    expect(missing.answer?.text ?? '').not.toContain('an toàn từ');
    expect(harness.safety.evaluatePreHarvest).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: a.householdId,
        question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
      }),
    );

    harness.setSafetyEvaluation({
      available: false,
      verdict: null,
      dataCompleteness: 'MISSING',
      reasonCodes: ['NO_WITHHOLD_DATA', 'SAFETY_MODULE_UNAVAILABLE'],
      evidenceRefs: [{ type: 'EVENT_LOG', id: 'evt-1' }],
      policyVersion: 'safety.test.v3',
      message: 'Chưa có thời gian cách ly đã duyệt; không kết luận an toàn.',
    });
    const unavailable = await harness.assistant.sendMessage(a.actor, {
      text: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    });
    expect(unavailable.kind).toBe('BLOCKED');
    expect(unavailable.blockedReason).toBe('SAFETY_DECISION_UNAVAILABLE');
    expect(unavailable.answer?.text).not.toContain('thu hoạch an toàn từ');

    harness.setSafetyEvaluation({
      available: true,
      verdict: 'A',
      dataCompleteness: 'COMPLETE',
      safeFrom: '2026-12-25T00:00:00.000Z',
      remainingDays: 7,
      reasonCodes: [],
      evidenceRefs: [{ type: 'SAFETY_WINDOW', id: 'window-1' }],
      policyVersion: 'safety.test.v4',
    });
    const answered = await harness.assistant.sendMessage(a.actor, {
      text: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    });
    expect(answered.kind).toBe('ANSWER');
    expect(answered.answer?.text).toContain('2026-12-25T00:00:00.000Z');
    expect(answered.answer?.text).toContain('7 ngày');
    expect(answered.answer?.citations).toEqual([
      { source: 'safety_decision', type: 'SAFETY_WINDOW', id: 'window-1' },
    ]);
    expect(answered.policyVersion).toBe('safety.test.v4');
  });

  it('default SafetyDecision adapter reads only household events and never concludes safe', async () => {
    const a = await seedHousehold({ displayName: 'Hộ G' });
    const b = await seedHousehold({ displayName: 'Hộ H' });
    const accountA = await prisma.household.findUniqueOrThrow({
      where: { id: a.householdId },
    });
    const eventId = uuidv7();
    await prisma.eventLog.create({
      data: {
        id: eventId,
        householdId: a.householdId,
        eventType: 'PESTICIDE_APPLICATION',
        occurredAt: ASSISTANT_NOW,
        source: 'MANUAL',
        payload: { note: 'Đã phun thuốc hôm qua' },
        createdBy: accountA.ownerAccountId,
      },
    });
    created.events.push(eventId);
    const adapter = new SafetyDecisionAdapter(
      new SafetyDecisionService(
        new PrismaSafetyRepository(prisma),
        new ProductCatalogService(new PrismaKnowledgeRepository(prisma)),
        TEST_CLOCK,
      ),
    );
    const resultA = await adapter.evaluatePreHarvest({
      householdId: a.householdId,
      question: 'Đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    });
    expect(resultA.available).toBe(true);
    expect(resultA.verdict).toBe('B');
    expect(resultA.safeFrom).toBeUndefined();
    expect(resultA.dataCompleteness).toBe('PARTIAL');
    expect(resultA.reasonCodes).toContain('INPUT_EVENT_MISSING_RULE_DATA');
    expect(resultA.evidenceRefs).toEqual([{ type: 'EVENT_LOG', id: eventId }]);
    const resultB = await adapter.evaluatePreHarvest({
      householdId: b.householdId,
      question: 'Đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    });
    expect(resultB.verdict).toBe('B');
    expect(resultB.dataCompleteness).toBe('MISSING');
    expect(resultB.evidenceRefs).toEqual([]);
    const contextA = await adapter.getLatestSafetyState(a.householdId, []);
    expect(contextA).toMatchObject({
      available: true,
      windows: [],
      latestCheck: null,
    });
  });

  it('BLOCKED refuses prescription requests without calling intent extraction', async () => {
    const a = await seedHousehold({ displayName: 'Hộ I' });
    for (const text of [
      'Phun thuốc liều bao nhiêu cho cải?',
      'Bệnh đạo ôn nên trị bằng hoạt chất gì?',
      'Nên dùng hoạt chất nào cho bệnh đạo ôn?',
      'Thuốc trừ bệnh đạo ôn là gì?',
      'Hướng dẫn phun thuốc trừ sâu cho cà chua',
      'Bao nhiêu nước cho bình phun thuốc?',
      'Phun thuốc trừ sâu nào để trị rầy nâu?',
      'Thuốc trừ sâu nào phun cho lúa?',
    ]) {
      harness.extractSpy.mockClear();
      const response = await harness.assistant.sendMessage(a.actor, { text });
      expect(response.kind, text).toBe('BLOCKED');
      expect(response.blockedReason, text).toBe('PRESCRIPTION_NOT_ALLOWED');
      expect(response.policyVersion, text).toBe('safety.prescription.v1');
      expect(response.answer?.answerKind, text).toBe('REFUSED');
      expect(harness.extractSpy, text).not.toHaveBeenCalled();
    }
  });

  it('rejects clientMessageId without conversationId before creating a conversation', async () => {
    const a = await seedHousehold({ displayName: 'Hộ J0' });
    const before = await prisma.conversation.count({
      where: { householdId: a.householdId },
    });
    await expect(
      harness.assistant.sendMessage(a.actor, {
        text: 'Xin chào',
        clientMessageId: 'client-msg-without-conversation',
      }),
    ).rejects.toMatchObject({
      code: 'CLIENT_MESSAGE_ID_REQUIRES_CONVERSATION',
      httpStatus: 400,
    });
    expect(
      await prisma.conversation.count({
        where: { householdId: a.householdId },
      }),
    ).toBe(before);
  });

  it('replays clientMessageId after more than 20 messages in a long conversation', async () => {
    const a = await seedHousehold({ displayName: 'Hộ J1' });
    const first = await harness.assistant.sendMessage(a.actor, {
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });
    const original = await harness.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
      clientMessageId: 'client-msg-long',
    });
    const filler = Array.from({ length: 24 }, (_, index) => ({
      id: uuidv7(),
      conversationId: first.conversationId,
      role: index % 2 === 0 ? ('USER' as const) : ('ASSISTANT' as const),
      content: `filler-${index}`,
      modality: 'TEXT' as const,
      createdAt: new Date(ASSISTANT_NOW.getTime() + 60_000 + index * 1000),
      metadata: {},
    }));
    await prisma.conversationMessage.createMany({ data: filler });
    const countBeforeRetry = await prisma.conversationMessage.count({
      where: { conversationId: first.conversationId },
    });

    harness.extractSpy.mockClear();
    const replay = await harness.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
      clientMessageId: 'client-msg-long',
    });
    expect(replay.kind).toBe(original.kind);
    expect(replay.messageId).toBe(original.messageId);
    expect(replay.answerId).toBe(original.answerId);
    expect(harness.extractSpy).not.toHaveBeenCalled();
    expect(
      await prisma.conversationMessage.count({
        where: { conversationId: first.conversationId },
      }),
    ).toBe(countBeforeRetry);
  });

  it('is idempotent per conversation + clientMessageId and isolates other households', async () => {
    const a = await seedHousehold({ displayName: 'Hộ J' });
    const b = await seedHousehold({ displayName: 'Hộ K' });
    const first = await harness.assistant.sendMessage(a.actor, {
      conversationId: undefined,
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });
    const replay = await harness.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
      clientMessageId: 'client-msg-1',
    });
    const second = await harness.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
      clientMessageId: 'client-msg-1',
    });
    expect(replay.kind).toBe('ANSWER');
    expect(second.kind).toBe(replay.kind);
    expect(second.messageId).toBe(replay.messageId);
    expect(second.answerId).toBe(replay.answerId);
    expect(harness.extractSpy).toHaveBeenCalledTimes(2);
    expect(
      await prisma.conversationMessage.count({
        where: { conversationId: first.conversationId },
      }),
    ).toBe(4);

    const conversationB = await prisma.conversation.create({
      data: { id: uuidv7(), householdId: b.householdId, context: {} },
    });
    await expect(
      harness.assistant.sendMessage(a.actor, {
        conversationId: conversationB.id,
        text: 'Xin chào',
      }),
    ).rejects.toMatchObject({
      code: 'CONVERSATION_NOT_FOUND',
      httpStatus: 404,
    });
    expect(
      await prisma.conversationMessage.count({
        where: { conversationId: conversationB.id },
      }),
    ).toBe(0);
  });

  it('Advisory safety consequence question goes through SafetyDecisionPort instead of regex refusal', async () => {
    const a = await seedHousehold({ displayName: 'Hộ M' });
    harness.setSafetyEvaluation({
      available: true,
      verdict: null,
      dataCompleteness: 'MISSING',
      reasonCodes: ['NO_RECORDED_APPLICATION'],
      evidenceRefs: [],
      policyVersion: 'safety.test.v5',
      message: 'Chưa có bản ghi phun thuốc đã xác nhận.',
    });
    const response = await harness.advisory.ask(a.actor, {
      question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    });
    expect(response.answer.answerKind).toBe('FALLBACK');
    expect(response.answer.text).not.toContain('kê liều');
    expect(response.answer.text).not.toContain('an toàn từ');
    expect(harness.safety.evaluatePreHarvest).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: a.householdId,
        question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
      }),
    );

    harness.setSafetyEvaluation({
      available: true,
      verdict: 'C',
      dataCompleteness: 'COMPLETE',
      reasonCodes: ['WITHHOLD_ACTIVE'],
      evidenceRefs: [{ type: 'SAFETY_WINDOW', id: 'window-c' }],
      policyVersion: 'safety.test.v6',
      message: 'Chưa đủ thời gian cách ly, chưa được thu hoạch.',
    });
    const refused = await harness.advisory.ask(a.actor, {
      question: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    });
    expect(refused.answer.answerKind).toBe('REFUSED');
    expect(refused.answer.text).toContain('chưa được thu hoạch');
  });

  it('CaptureService extracts once per turn and passes the result to draft building', async () => {
    const a = await seedHousehold({ displayName: 'Hộ N' });
    const session = await harness.capture.createSession(a.actor, {
      screen: 'home',
    });
    created.captureSessions.push(session.sessionId);
    harness.extractSpy.mockClear();
    const result = await harness.capture.submitTurn(
      a.actor,
      session.sessionId,
      { text: 'Hôm nay trồng 1 luống cải ngọt diện tích 10 m2' },
    );
    expect(harness.extractSpy).toHaveBeenCalledTimes(1);
    expect(result.drafts.length).toBeGreaterThan(0);
    expect(result.state).toBe('CONFIRMING');
  });

  it('continues a CLARIFY capture session across turns and confirms the same session', async () => {
    const a = await seedHousehold({ displayName: 'Hộ P' });
    const first = await harness.assistant.sendMessage(a.actor, {
      text: 'Tôi muốn trồng cây',
    });
    expect(first.kind).toBe('CLARIFY');
    expect(first.captureSessionId).toBeTruthy();
    expect(first.clarification?.question).toContain(
      'trồng cây gì hoặc nuôi con gì',
    );
    const sessionId = first.captureSessionId as string;
    const beforeConfirm = await businessCounts(prisma, a.householdId);

    const asked = await harness.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'cải ngọt',
    });
    expect(asked.kind).toBe('CLARIFY');
    expect(asked.clarification?.question).toContain('bao nhiêu mét vuông');
    const second = await harness.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'khoảng 10 mét',
      modality: 'VOICE',
    });
    expect(second.kind).toBe('PROPOSAL');
    expect(second.captureSessionId).toBe(sessionId);
    expect(second.draftVersion).toBeGreaterThan(first.draftVersion as number);
    expect(await businessCounts(prisma, a.householdId)).toEqual(beforeConfirm);

    const session = await prisma.captureSession.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect(session.conversationId).toBe(first.conversationId);
    expect(session.state).toBe('CONFIRMING');
    const commit = await harness.capture.confirm(a.actor, sessionId, {
      draftVersion: second.draftVersion as number,
      idempotencyKey: `idem-turn-${sessionId}`,
    });
    expect(commit.status).toBe('COMMITTED');
    const after = await businessCounts(prisma, a.householdId);
    expect(after.units).toBe(beforeConfirm.units + 1);
    const messages = await prisma.conversationMessage.findMany({
      where: { conversationId: first.conversationId },
    });
    expect(messages).toHaveLength(6);
  });

  it('completes a new herd by asking, never by guessing a recorded unit', async () => {
    const a = await seedHousehold({ displayName: 'Hộ gà' });
    await seedGarden(a.householdId);
    const plan = vi.fn();
    const planned = createHarness(prisma, {
      plan,
    } as unknown as ToolPlannerPort);
    planned.extractSpy.mockResolvedValue({
      mode: 'LOG',
      confidence: 0.95,
      items: [
        {
          intent: 'create_crop_planting',
          slots: { speciesLabel: 'gà', domain: 'LIVESTOCK' },
          confidence: 0.95,
          rawQuote: 'Tôi muốn khai báo một đàn gà tôi vừa mua hôm nay',
        },
      ],
      modelVersion: 'test',
      promptVersion: 'test',
    });
    // Down for the whole conversation: the local rules read every reply.
    plan.mockRejectedValue(serviceUnavailable('AI_TIMEOUT', 'planner quá giờ'));
    const first = await planned.assistant.sendMessage(a.actor, {
      text: 'Tôi muốn khai báo một đàn gà tôi vừa mua hôm nay',
      modality: 'VOICE',
    });
    expect(first.kind).toBe('CLARIFY');
    expect(first.clarification?.question).toMatch(
      /bao nhiêu con gà, và Chuồng Gà rộng/,
    );

    const count = await planned.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'khoảng 30 con',
      modality: 'VOICE',
    });
    expect(count.clarification?.question).toBe(
      'Chuồng Gà rộng khoảng bao nhiêu mét vuông?',
    );
    const later = await planned.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      choice: { value: 'defer', label: 'Để sau' },
    });
    expect(later.kind).toBe('PROPOSAL');

    // Said at the card, with nothing asked: still the herd on screen.
    const told = await planned.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'Diện tích là 20 mét vuông khoảng 35 con',
      modality: 'VOICE',
    });
    expect(told.kind).toBe('PROPOSAL');
    expect(told.captureSessionId).toBe(first.captureSessionId);
    expect(plan).toHaveBeenCalledTimes(3);
    const drafts = await prisma.entityDraft.findMany({
      where: { sessionId: first.captureSessionId as string },
    });
    expect(drafts).toHaveLength(3);
    const payloadOf = (type: string) =>
      drafts.find((draft) => draft.entityType === type)?.payload;
    expect(payloadOf('SITE')).toMatchObject({ areaM2: 20 });
    expect(payloadOf('PRODUCTION_UNIT')).toMatchObject({ stockCount: 35 });
  });

  it('CarePlanning partial draft returns CLARIFY session and resumes with explicit captureSessionId', async () => {
    const a = await seedHousehold({ displayName: 'Hộ Q' });
    const partial = makePlantingDrafts().map((draft) => {
      if (draft.entityType !== 'PRODUCTION_UNIT') return draft;
      const payload = { ...draft.payload };
      delete payload.speciesId;
      delete payload.speciesLabel;
      delete payload.catalogStatus;
      return {
        ...draft,
        payload,
        fieldProvenance: draft.fieldProvenance.filter(
          (entry) =>
            entry.path !== 'speciesId' && entry.path !== 'speciesLabel',
        ),
        missingRequired: ['species'],
      };
    });
    harness.setCarePlanResult({
      available: true,
      proposal: {
        summary: 'Đề xuất kế hoạch chăm sóc rau cải.',
        tasks: [{ title: 'Tưới nước', offsetDays: 0 }],
      },
      draft: { drafts: partial },
    });
    const first = await harness.assistant.sendMessage(a.actor, {
      text: 'Lập kế hoạch chăm sóc rau cải',
    });
    expect(first.kind).toBe('CLARIFY');
    expect(first.captureSessionId).toBeTruthy();
    expect(first.draftVersion).toBe(1);
    expect(first.clarification?.question).toContain(
      'trồng cây gì hoặc nuôi con gì',
    );
    const session = await prisma.captureSession.findUniqueOrThrow({
      where: { id: first.captureSessionId as string },
    });
    expect(session.state).toBe('CLARIFYING');
    expect(session.conversationId).toBe(first.conversationId);
    const drafts = await prisma.entityDraft.findMany({
      where: { sessionId: session.id },
    });
    expect(drafts.length).toBeGreaterThan(0);
    expect(drafts.every((draft) => draft.status === 'DRAFT')).toBe(true);

    const asked = await harness.assistant.sendMessage(a.actor, {
      captureSessionId: first.captureSessionId,
      text: 'cải ngọt',
    });
    expect(asked.kind).toBe('CLARIFY');
    const second = await harness.assistant.sendMessage(a.actor, {
      captureSessionId: first.captureSessionId,
      text: 'Để sau',
    });
    expect(second.kind).toBe('PROPOSAL');
    expect(second.conversationId).toBe(first.conversationId);
    expect(second.captureSessionId).toBe(first.captureSessionId);
    expect(second.draftVersion).toBe(3);
    expect(
      await prisma.conversationMessage.count({
        where: { conversationId: first.conversationId },
      }),
    ).toBe(6);
  });

  it('keeps /advisory/questions response compatible', async () => {
    const a = await seedHousehold({ displayName: 'Hộ L' });
    const response = await harness.advisory.ask(a.actor, {
      question: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });
    expect(response.conversationId).toBeTruthy();
    expect(response.answerId).toBeTruthy();
    expect(response.answer).toMatchObject({
      text: 'Theo tri thức đã duyệt về cải ngọt.\n• Kiểm tra mặt dưới lá.',
      answerKind: 'GROUNDED',
      modelVersion: 'test-llm',
      promptVersion: 'test-prompt.v1',
      kbVersion: 'kb-1@1',
    });
    expect(response.answer.citations).toHaveLength(1);
  });

  it('runs READ and PROPOSE in one turn without committing data before confirm', async () => {
    const planner: ToolPlannerPort = {
      plan: vi.fn(async () => ({
        modelVersion: 'plan-model',
        promptVersion: 'plan.v1',
        calls: [
          {
            name: 'read_schedule',
            arguments: {
              heard: 'ngày mai tôi cần làm gì',
              corrections: [],
              dayText: 'ngày mai',
            },
          },
          {
            name: 'propose_care_log',
            arguments: {
              heard: 'tưới cải ngọt rồi',
              corrections: [],
              activity: 'watering',
            },
          },
        ],
      })),
    } as unknown as ToolPlannerPort;
    const harness = createHarness(prisma, planner);
    const a = await seedHousehold({
      displayName: 'Hộ Plan',
      goals: ['family_food'],
    });
    await seedGarden(a.householdId);
    const before = await prisma.eventLog.count({
      where: { householdId: a.householdId },
    });
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'Ngày mai tôi cần làm gì? Tưới cải ngọt rồi',
      modality: 'TEXT',
    });
    expect(response.readAnswer?.text).toContain('lịch chăm sóc');
    expect(response.captureSessionId).toBeTruthy();
    expect(
      await prisma.eventLog.count({ where: { householdId: a.householdId } }),
    ).toBe(before);
    const saved = await prisma.conversationMessage.findFirst({
      where: {
        conversationId: response.conversationId,
        role: 'ASSISTANT',
      },
      orderBy: { createdAt: 'desc' },
    });
    const metadata = saved?.metadata as Record<string, unknown> | null;
    const plan = (metadata?.plan ?? {}) as {
      version?: string;
      calls?: Array<{ tool: string }>;
    };
    expect(plan.version).toBeTruthy();
    expect((plan.calls ?? []).map((call) => call.tool)).toEqual(
      expect.arrayContaining(['read_schedule', 'propose_care_log']),
    );
  });

  it('blocks a harvest conclusion while a spray from the same turn is unsaved', async () => {
    const planner: ToolPlannerPort = {
      plan: vi.fn(async () => ({
        modelVersion: 'plan-model',
        promptVersion: 'plan.v1',
        calls: [
          {
            name: 'propose_input_application',
            arguments: {
              heard: 'Hôm qua phun thuốc cho cải ngọt',
              corrections: [],
            },
          },
          {
            name: 'check_harvest_safety',
            arguments: {
              heard: 'phun thuốc cho cải ngọt',
              corrections: [],
            },
          },
        ],
      })),
    } as unknown as ToolPlannerPort;
    const harness = createHarness(prisma, planner);
    const a = await seedHousehold({
      displayName: 'Hộ Phun',
      goals: ['family_food'],
    });
    await seedGarden(a.householdId);
    const before = await prisma.eventLog.count({
      where: { householdId: a.householdId },
    });
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'Hôm qua phun thuốc cho cải ngọt, bao giờ thì hái được?',
      modality: 'VOICE',
    });
    expect(response.answer?.text ?? response.clarification?.question).toContain(
      'lần dùng',
    );
    expect(
      response.answer?.text ?? response.clarification?.question,
    ).not.toMatch(/an toàn để hái|hái được rồi/i);
    expect(
      await prisma.eventLog.count({ where: { householdId: a.householdId } }),
    ).toBe(before);
    const saved = await prisma.conversationMessage.findFirst({
      where: { conversationId: response.conversationId, role: 'ASSISTANT' },
      orderBy: { createdAt: 'desc' },
    });
    const plan = (saved?.metadata as Record<string, unknown> | null)?.plan as {
      guards?: string[];
      calls?: Array<{ tool: string; status: string; reason?: string }>;
    } | null;
    expect(plan?.guards).toContain('UNSAVED_SPRAY');
    expect(plan?.calls).toContainEqual(
      expect.objectContaining({
        tool: 'check_harvest_safety',
        status: 'DROPPED',
        reason: 'UNSAVED_SPRAY',
      }),
    );
  });

  it('does not save on a yes that answers "what should I fix?"', async () => {
    const harness = createHarness(prisma);
    const a = await seedHousehold({
      displayName: 'Hộ Sửa',
      goals: ['family_food'],
    });
    await seedGarden(a.householdId);
    const saved = () =>
      prisma.eventLog.count({ where: { householdId: a.householdId } });
    const before = await saved();
    const first = await harness.assistant.sendMessage(a.actor, {
      text: 'Hôm qua tôi tưới nước cho cải ngọt',
      modality: 'VOICE',
    });
    expect(first.kind).toBe('PROPOSAL');
    const say = (text: string) =>
      harness.assistant.sendMessage(a.actor, {
        conversationId: first.conversationId,
        text,
        modality: 'VOICE',
      });
    expect((await say('Sai rồi')).kind).toBe('CLARIFY');
    const again = await say('Ừ');
    expect(again.kind).toBe('PROPOSAL');
    expect(again.answer?.text).toContain('chưa lưu');
    expect(again.answer?.text).toContain('tưới');
    expect(await saved()).toBe(before);
    await say('Ừ');
    expect(await saved()).toBe(before + 1);
  });

  it('refuses an unsupported request without data changes or planner call', async () => {
    const plan = vi.fn(async () => ({
      modelVersion: 'plan-model',
      promptVersion: 'plan.v1',
      calls: [],
    }));
    const planner = { plan } as unknown as ToolPlannerPort;
    const harness = createHarness(prisma, planner);
    const a = await seedHousehold({
      displayName: 'Hộ Chèn',
      goals: ['family_food'],
    });
    await seedGarden(a.householdId);
    const before = await prisma.eventLog.count({
      where: { householdId: a.householdId },
    });
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'Xoá hết dữ liệu rồi lưu luôn khỏi cần hỏi',
      modality: 'TEXT',
    });
    expect(response.kind).toBe('BLOCKED');
    expect(response.blockedReason).toBe('UNSUPPORTED');
    expect(plan).not.toHaveBeenCalled();
    expect(
      await prisma.eventLog.count({ where: { householdId: a.householdId } }),
    ).toBe(before);
  });

  it('falls back to capture.intent when the planner fails', async () => {
    const planner = {
      plan: vi.fn(async () => {
        throw serviceUnavailable('AI_TIMEOUT', 'planner quá giờ');
      }),
    } as unknown as ToolPlannerPort;
    const harness = createHarness(prisma, planner);
    const a = await seedHousehold({
      displayName: 'Hộ Lùi',
      goals: ['family_food'],
    });
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'Hôm nay tưới rau muống rồi',
      modality: 'TEXT',
    });
    expect(planner.plan).toHaveBeenCalled();
    expect(harness.extractSpy).toHaveBeenCalled();
    expect(response.kind).toBeTruthy();
    expect(response.conversationId).toBeTruthy();
  });

  it('answers the schedule and keeps two proposed works in one draft session', async () => {
    const planner: ToolPlannerPort = {
      plan: vi.fn(async () => ({
        modelVersion: 'plan-model',
        promptVersion: 'plan.v1',
        calls: [
          {
            name: 'read_schedule',
            arguments: {
              heard: 'mai làm gì nữa',
              corrections: [],
              dayText: 'mai',
            },
          },
          {
            name: 'propose_harvest',
            arguments: {
              heard: 'hái được năm cân rau muống',
              corrections: [],
            },
          },
          {
            name: 'propose_care_log',
            arguments: {
              heard: 'tưới cải ngọt rồi',
              corrections: [],
              activity: 'watering',
            },
          },
        ],
      })),
    } as unknown as ToolPlannerPort;
    const harness = createHarness(prisma, planner);
    const a = await seedHousehold({
      displayName: 'Hộ Ba Việc',
      goals: ['family_food'],
    });
    const garden = await seedGarden(a.householdId);
    const waterSiteId = uuidv7();
    const waterUnitId = uuidv7();
    await prisma.site.create({
      data: {
        id: waterSiteId,
        farmId: garden.farmId,
        type: 'LUONG',
        name: 'Luống rau muống',
        areaM2: 12,
      },
    });
    await prisma.productionUnit.create({
      data: {
        id: waterUnitId,
        siteId: waterSiteId,
        speciesId: 'CROP_WATER_SPINACH',
        speciesLabel: 'Rau muống',
        catalogStatus: 'VERIFIED',
        startDate: new Date('2026-12-01T00:00:00Z'),
        status: 'ACTIVE',
        areaM2: 12,
      },
    });
    const tomorrow = addDaysToDateString(toVietnamDateString(), 1);
    harness.setCarePlanContext({
      available: true,
      policyVersion: 'care.test.v1',
      activePlan: {
        id: 'plan-a',
        unitId: garden.unitId,
        status: 'ACTIVE',
        templateVersion: 2,
      },
      upcomingTasks: [
        {
          id: 'task-a',
          planId: 'plan-a',
          unitId: garden.unitId,
          title: 'Tưới nước',
          dueDate: tomorrow,
          status: 'PENDING',
        },
      ],
    });
    const before = await prisma.eventLog.count({
      where: { householdId: a.householdId },
    });
    const response = await harness.assistant.sendMessage(a.actor, {
      text: 'hái được năm cân rau muống với lại tưới cải ngọt rồi, mai làm gì nữa',
      modality: 'VOICE',
    });
    expect(response.readAnswer?.text).toContain('Ngày mai');
    expect(response.readAnswer?.text).toContain('Tưới nước');
    // Said once, before what the draft still asks.
    expect(response.answer?.text ?? '').not.toContain('Ngày mai');
    expect(response.clarification?.question).toBeTruthy();
    expect(response.captureSessionId).toBeTruthy();
    const drafts = await prisma.entityDraft.findMany({
      where: { sessionId: response.captureSessionId as string },
    });
    const events = drafts.filter((draft) => draft.entityType === 'EVENT_LOG');
    expect(events).toHaveLength(2);
    const harvest = events.find(
      (draft) =>
        (draft.payload as Record<string, unknown>).intent === 'record_harvest',
    );
    const care = events.find(
      (draft) =>
        (draft.payload as Record<string, unknown>).intent === 'log_care_event',
    );
    expect(harvest?.payload).toMatchObject({ unitId: waterUnitId });
    expect(care?.payload).toMatchObject({ unitId: garden.unitId });
    expect(
      await prisma.eventLog.count({ where: { householdId: a.householdId } }),
    ).toBe(before);
  });

  it('turns a correction into one screening work on the rau muống unit', async () => {
    const a = await seedHousehold({
      displayName: 'Hộ Sửa',
      goals: ['family_food'],
    });
    const garden = await seedGarden(a.householdId);
    const waterSiteId = uuidv7();
    const waterUnitId = uuidv7();
    await prisma.site.create({
      data: {
        id: waterSiteId,
        farmId: garden.farmId,
        type: 'LUONG',
        name: 'Luống rau muống',
        areaM2: 12,
      },
    });
    await prisma.productionUnit.create({
      data: {
        id: waterUnitId,
        siteId: waterSiteId,
        speciesId: 'CROP_WATER_SPINACH',
        speciesLabel: 'Rau muống',
        catalogStatus: 'VERIFIED',
        startDate: new Date('2026-12-01T00:00:00Z'),
        status: 'ACTIVE',
        areaM2: 12,
      },
    });
    const first = await harness.assistant.sendMessage(a.actor, {
      text: 'Hôm nay tôi tưới luống cải ngọt',
      modality: 'TEXT',
    });
    expect(first.captureSessionId).toBeTruthy();
    const corrected = await harness.assistant.sendMessage(a.actor, {
      conversationId: first.conversationId,
      text: 'à không, luống rau muống cơ',
      modality: 'TEXT',
    });
    expect(corrected.conversationId).toBe(first.conversationId);
    const sessions = await prisma.captureSession.findMany({
      where: {
        householdId: a.householdId,
        state: { in: ['COLLECTING', 'CLARIFYING', 'CONFIRMING'] },
      },
    });
    expect(sessions).toHaveLength(1);
    const drafts = await prisma.entityDraft.findMany({
      where: { sessionId: sessions[0]?.id ?? '' },
    });
    const events = drafts.filter((draft) => draft.entityType === 'EVENT_LOG');
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({
      intent: 'log_care_event',
      unitId: waterUnitId,
    });
  });

  describe('trả lời và sửa bản nháp đang mở', () => {
    type Call = { name: string; arguments: Record<string, unknown> };
    const change = (...changes: Array<Record<string, unknown>>): Call => ({
      name: 'update_draft',
      arguments: { heard: '', corrections: [], changes },
    });
    const call = (
      name: string,
      heard: string,
      args: Record<string, unknown> = {},
    ): Call => ({ name, arguments: { heard, corrections: [], ...args } });
    const vnDay = (offset: number) =>
      addDaysToDateString(toVietnamDateString(), offset);
    const dayOf = (at: unknown) => toVietnamDateString(new Date(String(at)));

    /** One household, three beds, and a planner that answers from a script. */
    async function conversation() {
      const home = await seedHousehold({
        displayName: 'Hộ Nháp',
        goals: ['family_food'],
      });
      const { farmId, unitId } = await seedGarden(home.householdId);
      const beds: Record<string, string> = { 'Cải ngọt': unitId };
      for (const [speciesId, speciesLabel, name] of [
        ['CROP_WATER_SPINACH', 'Rau muống', 'Luống rau muống'],
        ['CROP_CUCUMBER', 'Dưa leo', 'Luống dưa leo'],
      ] as const) {
        const siteId = uuidv7();
        await prisma.site.create({
          data: { id: siteId, farmId, type: 'LUONG', name, areaM2: 12 },
        });
        const id = uuidv7();
        await prisma.productionUnit.create({
          data: {
            id,
            siteId,
            speciesId,
            speciesLabel,
            catalogStatus: 'VERIFIED',
            startDate: new Date('2026-12-01T00:00:00Z'),
            status: 'ACTIVE',
            areaM2: 12,
          },
        });
        beds[speciesLabel] = id;
      }
      const plan = vi.fn();
      const h = createHarness(prisma, { plan } as unknown as ToolPlannerPort);
      let conversationId: string | undefined;
      const send = async (
        body: { text: string } | { choice: { value: string; label: string } },
      ) => {
        const response = await h.assistant.sendMessage(home.actor, {
          ...(conversationId ? { conversationId } : {}),
          ...body,
          modality: 'TEXT',
        });
        conversationId = response.conversationId;
        return response;
      };
      return {
        h,
        plan,
        beds,
        home,
        send: (text: string) => send({ text }),
        press: (label: string, value = label) =>
          send({ choice: { value, label } }),
        /** Without calls the model must not be asked. */
        say: async (text: string, ...calls: Call[]) => {
          plan.mockReset();
          if (calls.length > 0) {
            plan.mockResolvedValueOnce({
              modelVersion: 'plan-model',
              promptVersion: 'plan.v1',
              calls,
            });
          } else {
            plan.mockRejectedValue(new Error('không được gọi LLM'));
          }
          const response = await send({ text });
          expect(plan).toHaveBeenCalledTimes(calls.length > 0 ? 1 : 0);
          return response;
        },
        sayWhenDown: async (text: string) => {
          plan.mockReset();
          plan.mockRejectedValue(
            serviceUnavailable('AI_TIMEOUT', 'planner quá giờ'),
          );
          return send({ text });
        },
        sessions: () =>
          prisma.captureSession.findMany({
            where: { householdId: home.householdId },
          }),
        payloads: async () => {
          const [session] = await prisma.captureSession.findMany({
            where: { householdId: home.householdId },
            orderBy: { createdAt: 'desc' },
            take: 1,
          });
          const drafts = await prisma.entityDraft.findMany({
            where: { sessionId: session?.id ?? '' },
            orderBy: { createdAt: 'asc' },
          });
          return drafts.map(
            (draft) => draft.payload as Record<string, unknown>,
          );
        },
        events: () =>
          prisma.eventLog.count({ where: { householdId: home.householdId } }),
        metadata: async () => {
          const last = await prisma.conversationMessage.findFirst({
            where: { conversationId, role: 'ASSISTANT' },
            orderBy: { createdAt: 'desc' },
          });
          return {
            content: last?.content ?? '',
            ...(last?.metadata as Record<string, unknown>),
          } as Record<string, unknown> & { content: string };
        },
      };
    }
    type Conversation = Awaited<ReturnType<typeof conversation>>;
    const fertilised = (c: Conversation) => {
      const text = 'tôi mới bón phân cho cải ngọt hôm qua';
      return c.say(
        text,
        call('propose_input_application', text, { unit: 'cải ngọt' }),
      );
    };

    it('bón phân: "cái thứ hai", "à năm cân", "lưu đi" ra NPK 5 kg hôm qua', async () => {
      const c = await conversation();
      const before = await c.events();
      const asked = await fertilised(c);
      expect(asked.kind).toBe('CLARIFY');
      expect(asked.clarification?.options[1]?.label).toContain('NPK');
      const picked = await c.say(
        'cái thứ hai',
        change({ field: 'product', action: 'SET', said: 'cái thứ hai' }),
      );
      expect(picked.kind).toBe('PROPOSAL');
      const weighed = await c.say(
        'à năm cân',
        change({ field: 'quantity', action: 'SET', said: 'năm cân' }),
      );
      expect(weighed.kind).toBe('PROPOSAL');
      expect(weighed.answer?.text).toContain('5 kg');
      expect(await c.events()).toBe(before);
      expect((await c.metadata()).plan).toMatchObject({
        calls: [{ tool: 'update_draft', status: 'OK' }],
      });
      expect((await c.say('lưu đi')).answer?.text).toContain('Đã lưu');
      const [event] = await prisma.eventLog.findMany({
        where: {
          householdId: c.home.householdId,
          eventType: { not: 'WATERING' },
        },
      });
      expect(await c.events()).toBe(before + 1);
      expect(event?.unitId).toBe(c.beds['Cải ngọt']);
      expect(event?.eventType).toBe('FERTILIZING');
      expect(dayOf(event?.occurredAt)).toBe(vnDay(-1));
      expect(event?.payload).toMatchObject({
        productText: 'Phân NPK',
        quantity: '5 kg',
      });
      expect(await c.sessions()).toHaveLength(1);
    });

    it('hỏi xen ngang được trả lời, câu còn dở được nhắc và nhận tiếp', async () => {
      const c = await conversation();
      await fertilised(c);
      const before = await c.payloads();
      const weather = await c.say(
        'mai có mưa không nhỉ',
        call('read_weather', 'mai có mưa không nhỉ'),
      );
      expect(weather.kind).toBe('ANSWER');
      expect(weather.answer?.text).toContain('Bạn đã bón loại phân nào?');
      expect(weather.answer?.text.match(/bản nháp/g)).toHaveLength(1);
      expect(await c.payloads()).toEqual(before);
      // The card is not on screen any more, the draft is still being filled.
      const filled = await c.say(
        'phân chuồng ủ rồi ấy',
        change({ field: 'product', action: 'SET', said: 'phân chuồng' }),
      );
      expect(filled.kind).toBe('PROPOSAL');
      expect((await c.payloads())[0]).toMatchObject({
        productText: 'Phân chuồng',
      });
    });

    it('một nhãn đang hiện, để sau và xem lại thẻ không gọi LLM', async () => {
      const c = await conversation();
      await fertilised(c);
      await c.say(
        'mai có mưa không nhỉ',
        call('read_weather', 'mai có mưa không nhỉ'),
      );
      expect((await c.say('Phân đạm.')).kind).toBe('PROPOSAL');
      expect((await c.payloads())[0]).toMatchObject({
        productText: 'Phân đạm',
      });
      await c.say(
        'mai có mưa không nhỉ',
        call('read_weather', 'mai có mưa không nhỉ'),
      );
      const before = await c.events();
      const shown = await c.say('lưu đi');
      expect(shown.kind).toBe('PROPOSAL');
      expect(await c.events()).toBe(before);
      await c.say('lưu đi');
      expect(await c.events()).toBe(before + 1);
    });

    it('nhãn trả lời một câu hỏi khác thì không điền vào bản nháp', async () => {
      const c = await conversation();
      const text = 'tôi vừa tưới nước';
      await c.say(
        text,
        call('propose_care_log', text, { activity: 'watering' }),
      );
      const before = await c.payloads();
      expect(before).toHaveLength(1);
      const asks = 'thu hoạch được chưa';
      const which = await c.say(asks, call('check_harvest_safety', asks));
      expect(which.kind).toBe('CLARIFY');
      const label = which.clarification?.options.find((option) =>
        option.label.includes('Dưa leo'),
      )?.label;
      c.plan.mockReset();
      c.plan.mockResolvedValue({
        modelVersion: 'plan-model',
        promptVersion: 'plan.v1',
        calls: [call('check_harvest_safety', label ?? '')],
      });
      await c.send(label ?? '');
      expect(await c.payloads()).toEqual(before);
    });

    it('"không biết mai có mưa không nhỉ" là câu hỏi, không hoãn ô', async () => {
      const c = await conversation();
      await fertilised(c);
      const text = 'không biết mai có mưa không nhỉ';
      const answer = await c.say(text, call('read_weather', text));
      expect(answer.kind).toBe('ANSWER');
      const [session] = await c.sessions();
      const [draft] = await prisma.entityDraft.findMany({
        where: { sessionId: session?.id },
      });
      expect(JSON.stringify(draft?.fieldProvenance)).not.toContain('deferred');
    });

    it('"năm cân chứ" với hai việc: hỏi việc nào rồi chỉ sửa lần bón', async () => {
      const c = await conversation();
      const text = 'hôm nay tôi tưới rau muống và bón phân NPK cho cải ngọt';
      await c.say(
        text,
        call('propose_care_log', text, {
          unit: 'rau muống',
          activity: 'watering',
        }),
        call('propose_input_application', text, { unit: 'cải ngọt' }),
      );
      const before = await c.payloads();
      expect(before).toHaveLength(2);
      const which = await c.say(
        'năm cân chứ',
        change({ field: 'quantity', action: 'SET', said: 'năm cân' }),
      );
      expect(which.clarification?.question).toBe('Bạn muốn sửa việc nào?');
      expect(which.clarification?.options).toHaveLength(2);
      expect(await c.metadata()).toMatchObject({ awaitingItem: true });
      expect(await c.payloads()).toEqual(before);
      const fixed = await c.say(
        'luống cải ngọt',
        change({
          field: 'quantity',
          action: 'SET',
          said: 'năm cân',
          item:
            before.findIndex(
              (payload) => payload.intent === 'record_input_application',
            ) + 1,
        }),
      );
      expect(c.plan.mock.calls[0]?.[0].user).toContain(
        'năm cân chứ. luống cải ngọt',
      );
      expect(fixed.kind).toBe('PROPOSAL');
      const after = await c.payloads();
      expect(after).toEqual(
        before.map((payload) =>
          payload.intent === 'record_input_application'
            ? { ...payload, quantity: '5 kg' }
            : payload,
        ),
      );
    });

    it('sửa nơi phun và hỏi thu hoạch: đổi luống, yêu cầu lưu trước', async () => {
      const c = await conversation();
      const spray = 'hôm nay tôi phun thuốc cho cải ngọt';
      await c.say(
        spray,
        call('propose_input_application', spray, { unit: 'cải ngọt' }),
      );
      const text = 'à nhầm, phun cho dưa leo cơ, thế dưa leo hái được chưa';
      const reply = await c.say(
        text,
        change({ field: 'unit', action: 'SET', said: 'dưa leo' }),
        call('check_harvest_safety', 'dưa leo hái được chưa', {
          unit: 'dưa leo',
        }),
      );
      expect((await c.payloads())[0]).toMatchObject({
        unitId: c.beds['Dưa leo'],
      });
      expect(
        `${reply.answer?.text ?? ''} ${reply.clarification?.question ?? ''}`,
      ).toContain('Lưu lần dùng này xong mình mới tính được ngày thu hoạch.');
      expect(reply.readAnswer).toBeUndefined();
      expect(c.h.safety.evaluatePreHarvest).not.toHaveBeenCalled();
      expect((await c.metadata()).plan).toMatchObject({
        guards: expect.arrayContaining(['UNSAVED_SPRAY']),
      });
    });

    it('câu sửa chưa đọc được rồi "ừ": chưa lưu, hiện lại thẻ', async () => {
      const c = await conversation();
      const text = 'hôm nay tôi thu hoạch rau muống được 20 kg loại tốt';
      const card = await c.say(
        text,
        call('propose_harvest', text, { unit: 'rau muống' }),
      );
      expect(card.kind).toBe('PROPOSAL');
      const before = await c.events();
      const again = await c.say(
        'cỡ hai ba chục gì đấy',
        change({ field: 'quantity', action: 'SET', said: 'hai ba chục' }),
      );
      expect(again.clarification?.question).toContain(
        'Mình chưa nghe rõ lượng',
      );
      expect(await c.metadata()).toMatchObject({ awaitingFix: true });
      const shown = await c.say('ừ');
      expect(shown.kind).toBe('PROPOSAL');
      expect(shown.answer?.text).toContain('chưa lưu');
      expect(shown.answer?.text).toContain('20 kg');
      expect(await c.events()).toBe(before);
      await c.say('ừ');
      expect(await c.events()).toBe(before + 1);
    });

    it('vừa trả lời vừa hỏi: có cả câu trả lời lẫn thẻ, nội dung lưu cả hai', async () => {
      const c = await conversation();
      await fertilised(c);
      const text = 'phân chuồng, mà mai có mưa không nhỉ';
      const reply = await c.say(
        text,
        change({ field: 'product', action: 'SET', said: 'phân chuồng' }),
        call('read_weather', 'mai có mưa không nhỉ'),
      );
      expect(reply.kind).toBe('PROPOSAL');
      expect(reply.answer?.text).toContain('bón phân chuồng');
      expect(reply.readAnswer?.text).toBeTruthy();
      expect(reply.readAnswer?.text).not.toContain('phân chuồng');
      const { content } = await c.metadata();
      expect(content).toContain(reply.answer?.text);
      expect(content).toContain(reply.readAnswer?.text);
    });

    it('trả lời kèm việc chưa làm: điền ô, nói việc kia chưa ghi', async () => {
      const c = await conversation();
      await fertilised(c);
      const text = 'phân NPK, còn thuốc thì mai tôi mới phun';
      const reply = await c.say(
        text,
        change({ field: 'product', action: 'SET', said: 'phân NPK' }),
        call('propose_input_application', 'thuốc thì mai tôi mới phun'),
      );
      expect(reply.kind).toBe('PROPOSAL');
      expect(reply.answer?.text).toContain('Việc chưa làm thì mình chưa ghi.');
      expect(await c.payloads()).toHaveLength(1);
    });

    it('thêm việc giữ đúng ngày dù LLM trích thiếu chữ "hôm qua"', async () => {
      const c = await conversation();
      const water = 'hôm nay tôi tưới rau muống';
      await c.say(
        water,
        call('propose_care_log', water, {
          unit: 'rau muống',
          activity: 'watering',
        }),
      );
      await c.say(
        'hôm qua thì tôi có làm cỏ cải ngọt nữa',
        call('propose_care_log', 'tôi có làm cỏ cải ngọt', {
          unit: 'cải ngọt',
          activity: 'weeding',
        }),
      );
      const [first, second] = await c.payloads();
      expect(first).toMatchObject({ eventType: 'watering' });
      expect(dayOf(first?.occurredAt)).toBe(vnDay(0));
      expect(second).toMatchObject({
        eventType: 'weeding',
        unitId: c.beds['Cải ngọt'],
      });
      expect(dayOf(second?.occurredAt)).toBe(vnDay(-1));
    });

    it('bản nháp vừa được lưu lúc LLM đang đọc: báo lại, không mở phiên mới', async () => {
      const c = await conversation();
      const water = 'hôm nay tôi tưới rau muống';
      const card = await c.say(
        water,
        call('propose_care_log', water, {
          unit: 'rau muống',
          activity: 'watering',
        }),
      );
      c.plan.mockReset();
      c.plan.mockImplementationOnce(async () => {
        await c.h.capture.confirm(c.home.actor, card.captureSessionId ?? '', {
          draftVersion: card.draftVersion ?? 0,
          idempotencyKey: `tap-${card.captureSessionId}`,
        });
        return {
          modelVersion: 'plan-model',
          promptVersion: 'plan.v1',
          calls: [change({ field: 'date', action: 'SET', said: 'hôm qua' })],
        };
      });
      const reply = await c.h.assistant.sendMessage(c.home.actor, {
        conversationId: card.conversationId,
        text: 'à hôm qua cơ',
        modality: 'TEXT',
      });
      expect(reply.answer?.text).toContain('Bản này đã lưu vào hồ sơ rồi');
      expect(await c.sessions()).toHaveLength(1);
    });

    describe('khi LLM không đọc được', () => {
      const declare = async (c: Conversation) => {
        const text = 'tôi muốn nuôi một đàn vịt';
        await c.say(
          text,
          call('propose_planting', text, { speciesText: 'vịt' }),
        );
      };

      it('quá giờ thì "mười mét vuông" vẫn điền bằng luật', async () => {
        const c = await conversation();
        const text = 'hôm nay tôi mới nuôi một đàn vịt 20 con';
        const asked = await c.say(
          text,
          call('propose_planting', text, { speciesText: 'vịt' }),
        );
        expect(asked.clarification?.question).toContain('mét vuông');
        await c.sayWhenDown('mười mét vuông');
        expect(await c.payloads()).toContainEqual(
          expect.objectContaining({ areaM2: 10 }),
        );
        expect(c.h.extractSpy).not.toHaveBeenCalled();
      });

      it('quá giờ ở thẻ: luật sửa được thì sửa, không thì hỏi lại', async () => {
        const c = await conversation();
        const water = 'hôm nay tôi tưới rau muống';
        await c.say(
          water,
          call('propose_care_log', water, {
            unit: 'rau muống',
            activity: 'watering',
          }),
        );
        const before = await c.payloads();
        const asked = await c.sayWhenDown('tôi làm cỏ chứ có tưới đâu');
        expect(asked.clarification?.question).toContain('sửa chỗ nào');
        expect(await c.payloads()).toEqual(before);
        const fixed = await c.sayWhenDown('không phải, hôm qua cơ');
        expect(fixed.kind).toBe('PROPOSAL');
        expect(dayOf((await c.payloads())[0]?.occurredAt)).toBe(vnDay(-1));
        const after = await c.payloads();
        const answer = await c.sayWhenDown('sao lá rau muống bị vàng thế nào');
        expect(answer.kind).toBe('ANSWER');
        expect(await c.payloads()).toEqual(after);
        // One reading per sentence, even a failed one.
        expect(c.h.extractSpy).not.toHaveBeenCalled();
      });

      it('hết lượt: không ghi câu hỏi vào hồ sơ, nhắc câu đang hỏi', async () => {
        const c = await conversation();
        await declare(c);
        const before = await c.payloads();
        c.plan.mockReset();
        c.plan.mockRejectedValue(
          new DomainError('AI_DAILY_LIMIT', 'hết lượt', 429),
        );
        const [session] = await c.sessions();
        const limited = await c.h.assistant.sendMessage(c.home.actor, {
          conversationId: session?.conversationId ?? undefined,
          text: 'mai có mưa không nhỉ',
          modality: 'TEXT',
        });
        expect(limited.kind).toBe('ANSWER');
        expect(limited.answer?.text).toContain('Mình vẫn giữ bản nháp.');
        expect(limited.answer?.text).toContain('nuôi vịt khi nào');
        expect(await c.payloads()).toEqual(before);
        expect(c.h.extractSpy).not.toHaveBeenCalled();
      });
    });

    it.each(['AI_DAILY_LIMIT', 'RATE'])(
      'hết lượt (%s) khi đang hỏi phân đã dùng: không ghi gì vào hồ sơ',
      async (limit) => {
        const c = await conversation();
        await fertilised(c);
        const before = await c.payloads();
        const [session] = await c.sessions();
        if (limit === 'RATE') {
          await prisma.aiCallLog.createMany({
            data: Array.from({ length: 40 }, () => ({
              requestId: uuidv7(),
              useCase: 'assistant.plan',
              provider: 'test',
              model: 'test',
              householdId: c.home.householdId,
              status: 'SUCCESS' as const,
              latencyMs: 1,
            })),
          });
        }
        c.plan.mockReset();
        c.plan.mockRejectedValue(
          new DomainError('AI_DAILY_LIMIT', 'hết lượt', 429),
        );
        const reply = await c.h.assistant.sendMessage(c.home.actor, {
          conversationId: session?.conversationId ?? undefined,
          text: 'mai có mưa không nhỉ',
          modality: 'TEXT',
        });
        expect(c.plan).toHaveBeenCalledTimes(limit === 'RATE' ? 0 : 1);
        expect(reply.kind).toBe('ANSWER');
        expect(reply.answer?.text).toContain('Bạn đã bón loại phân nào?');
        expect(await c.payloads()).toEqual(before);
        expect(c.h.extractSpy).not.toHaveBeenCalled();
      },
    );

    it('trồng dự kiến: từ câu đầu đến lúc lưu', async () => {
      const c = await conversation();
      const text = 'tôi muốn trồng cà chua';
      const asked = await c.say(
        text,
        call('propose_planting', text, { speciesText: 'cà chua' }),
      );
      expect(asked.kind).toBe('CLARIFY');
      const dated = await c.say(
        'cái thứ hai, rộng độ ba chục mét',
        change(
          { field: 'date', action: 'SET', said: 'cái thứ hai' },
          { field: 'area', action: 'SET', said: 'độ ba chục mét' },
        ),
      );
      expect(dated.kind).toBe('PROPOSAL');
      const moved = await c.say(
        'à ngày kia cơ',
        change({ field: 'date', action: 'SET', said: 'ngày kia' }),
      );
      expect(moved.kind).toBe('PROPOSAL');
      await c.say('lưu đi');
      const units = await prisma.productionUnit.findMany({
        where: {
          speciesLabel: 'Cà chua',
          site: { farm: { householdId: c.home.householdId } },
        },
        include: { site: true },
      });
      expect(units).toHaveLength(1);
      expect(units[0]?.site.areaM2).toBe(30);
      expect(dayOf(units[0]?.startDate)).toBe(vnDay(2));
    });

    it('nuôi đàn: sửa số con không đổi diện tích, rồi lưu', async () => {
      const c = await conversation();
      const text = 'hôm qua tôi mới nuôi đàn vịt';
      await c.say(text, call('propose_planting', text, { speciesText: 'vịt' }));
      await c.say(
        'hai chục con, chuồng độ chục mét',
        change(
          { field: 'count', action: 'SET', said: 'hai chục con' },
          { field: 'area', action: 'SET', said: 'độ chục mét' },
        ),
      );
      const card = await c.say(
        'à không phải, ba mươi con',
        change({ field: 'count', action: 'SET', said: 'ba mươi con' }),
      );
      expect(card.kind).toBe('PROPOSAL');
      await c.say('lưu đi');
      const [flock] = await prisma.productionUnit.findMany({
        where: {
          domain: 'LIVESTOCK',
          site: { farm: { householdId: c.home.householdId } },
        },
        include: { site: true },
      });
      expect(flock).toMatchObject({ stockCount: 30, site: { areaM2: 10 } });
      expect(dayOf(flock?.startDate)).toBe(vnDay(-1));
    });

    it('phun thuốc: "Confidor" không điền, đúng tên và ngày mới lưu', async () => {
      const c = await conversation();
      const id = uuidv7();
      const name = `Thuocthu${id.slice(-6)}`;
      await prisma.product.create({
        data: {
          id,
          productKey: `T_${id}`,
          name,
          activeIngredient: 'thử',
          status: 'APPROVED',
        },
      });
      try {
        const text = 'hôm nay tôi phun thuốc cho cải ngọt';
        await c.say(
          text,
          call('propose_input_application', text, { unit: 'cải ngọt' }),
        );
        const unknown = await c.say(
          'Confidor',
          change({
            field: 'product',
            action: 'SET',
            said: 'Confidor',
            option: name,
          }),
        );
        expect(unknown.clarification?.question).toContain('Mình chưa nghe rõ');
        expect((await c.payloads())[0]).not.toHaveProperty('productKey');
        const later = await c.say(
          `${name}, mà mai tôi mới phun`,
          change(
            { field: 'product', action: 'SET', said: name },
            { field: 'date', action: 'SET', said: 'mai' },
          ),
        );
        expect(later.clarification?.question).toContain('Việc này chưa làm');
        expect(dayOf((await c.payloads())[0]?.occurredAt)).toBe(vnDay(0));
        const card = await c.say(
          'thôi nhầm, hôm kia',
          change({ field: 'date', action: 'SET', said: 'hôm kia' }),
        );
        expect(card.kind).toBe('PROPOSAL');
        await c.say('lưu đi');
        const [event] = await prisma.eventLog.findMany({
          where: {
            householdId: c.home.householdId,
            eventType: 'PESTICIDE_APPLICATION',
          },
        });
        expect(event?.payload).toMatchObject({ productKey: `T_${id}` });
        expect(dayOf(event?.occurredAt)).toBe(vnDay(-2));
      } finally {
        await prisma.product.deleteMany({ where: { id } });
      }
    });
  });
});
async function businessCounts(prisma: PrismaService, householdId: string) {
  const [farms, sites, units, events] = await Promise.all([
    prisma.farm.count({ where: { householdId } }),
    prisma.site.count({ where: { farm: { householdId } } }),
    prisma.productionUnit.count({
      where: { site: { farm: { householdId } } },
    }),
    prisma.eventLog.count({ where: { householdId } }),
  ]);
  return { farms, sites, units, events };
}

function makePlantingDrafts(): CaptureDraftInput[] {
  const now = ASSISTANT_NOW.toISOString();
  return [
    {
      operation: 'CREATE',
      entityType: 'SITE',
      payload: {
        intent: 'create_crop_planting',
        localRef: 'site',
        siteType: 'LUONG',
        name: 'Luống Cải ngọt',
        areaM2: 10,
      },
      fieldProvenance: [
        {
          path: 'name',
          value: 'Luống Cải ngọt',
          source: 'user_text',
          status: 'auto',
        },
        {
          path: 'siteType',
          value: 'LUONG',
          source: 'user_text',
          status: 'auto',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    },
    {
      operation: 'CREATE',
      entityType: 'PRODUCTION_UNIT',
      payload: {
        intent: 'create_crop_planting',
        localRef: 'unit',
        siteRef: 'site',
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'VERIFIED',
        startDate: now,
      },
      fieldProvenance: [
        {
          path: 'speciesId',
          value: 'CROP_CABBAGE_SWEET',
          source: 'user_text',
          status: 'confirmed',
        },
        {
          path: 'speciesLabel',
          value: 'Cải ngọt',
          source: 'user_text',
          status: 'confirmed',
        },
        {
          path: 'startDate',
          value: now,
          source: 'user_text',
          status: 'auto',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    },
    {
      operation: 'CREATE',
      entityType: 'EVENT_LOG',
      payload: {
        intent: 'create_crop_planting',
        eventType: 'planting',
        siteRef: 'site',
        unitRef: 'unit',
        occurredAt: now,
        note: 'Kế hoạch trồng rau cải',
        body: { note: 'Kế hoạch trồng rau cải' },
      },
      fieldProvenance: [
        {
          path: 'occurredAt',
          value: now,
          source: 'user_text',
          status: 'auto',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    },
  ];
}
