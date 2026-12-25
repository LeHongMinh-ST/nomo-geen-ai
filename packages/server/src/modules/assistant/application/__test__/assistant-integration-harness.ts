import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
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
import type {
  CarePlanContext,
  SafetyContextSnapshot,
} from '../../../../shared/context/context-snapshot.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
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
import type {
  CarePlanningPort,
  CarePlanningRequest,
  CarePlanningResult,
} from '../../domain/care-planning.port.js';
import { AssistantService } from '../assistant.service.js';
import { ContextBuilder } from '../context-builder.service.js';
import { SessionContextService } from '../session-context.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
export const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
export const ASSISTANT_NOW = new Date('2026-12-18T03:00:00.000Z');
export const TEST_CLOCK = { now: () => ASSISTANT_NOW };

export interface Harness {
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

export function createHarness(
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

/** A real test database, seeded per test and cleaned after each one. */
export function assistantDatabase() {
  let rawClient: PrismaClient;
  let prisma: PrismaService;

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
    const catalog = new ReferenceCatalogService(
      new PrismaKnowledgeRepository(prisma),
    );
    await catalog.ensureDefaultCatalog();
  });

  afterAll(async () => {
    await rawClient.$disconnect();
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

  return {
    created,
    seedHousehold,
    seedGarden,
    get prisma() {
      return prisma;
    },
  };
}
