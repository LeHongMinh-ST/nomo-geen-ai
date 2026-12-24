import { ConfigService } from '@nestjs/config';
import { HouseholdService } from '../../modules/access-household/application/household.service.js';
import { PrismaAccessRepository } from '../../modules/access-household/infrastructure/prisma-access.repository.js';
import { AdvisoryService } from '../../modules/advisory/application/advisory.service.js';
import { PrismaAdvisoryRepository } from '../../modules/advisory/infrastructure/prisma-advisory.repository.js';
import { AssistantService } from '../../modules/assistant/application/assistant.service.js';
import { ContextBuilder } from '../../modules/assistant/application/context-builder.service.js';
import { SessionContextService } from '../../modules/assistant/application/session-context.service.js';
import { CarePlanningAdapter } from '../../modules/assistant/infrastructure/care-planning.adapter.js';
import { CaptureService } from '../../modules/capture/application/capture.service.js';
import { PrismaCaptureRepository } from '../../modules/capture/infrastructure/prisma-capture.repository.js';
import { CarePlanningService } from '../../modules/care-planning/application/care-planning.service.js';
import { CareReminderScheduler } from '../../modules/care-planning/application/care-reminder.scheduler.js';
import { SEED_CARE_TEMPLATES } from '../../modules/care-planning/domain/care-template-seed.js';
import { PrismaDiagnosisHealthReader } from '../../modules/diagnosis/infrastructure/prisma-diagnosis-health.reader.js';
import { FarmRecordsService } from '../../modules/farm-records/application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../../modules/farm-records/infrastructure/prisma-farm-records.repository.js';
import { KnowledgeService } from '../../modules/knowledge/application/knowledge.service.js';
import { PestDiseaseService } from '../../modules/knowledge/application/pest-disease.service.js';
import { ProductCatalogService } from '../../modules/knowledge/application/product-catalog.service.js';
import { ReferenceCatalogService } from '../../modules/knowledge/application/reference-catalog.service.js';
import { UnansweredQuestionService } from '../../modules/knowledge/application/unanswered-question.service.js';
import { buildAdminUnitReferenceEntries } from '../../modules/knowledge/domain/admin-unit-catalog.js';
import type { KnowledgeSearchPort } from '../../modules/knowledge/domain/knowledge-search.port.js';
import { SPECIES_SEED } from '../../modules/knowledge/domain/species-catalog.js';
import { PrismaKnowledgeRepository } from '../../modules/knowledge/infrastructure/prisma-knowledge.repository.js';
import { NotificationsConsumer } from '../../modules/notifications/application/notifications.consumer.js';
import { NotificationsService } from '../../modules/notifications/application/notifications.service.js';
import { PushNotificationService } from '../../modules/notifications/application/push-notification.service.js';
import { PrismaNotificationRepository } from '../../modules/notifications/infrastructure/prisma-notification.repository.js';
import { SafetyDecisionService } from '../../modules/safety-decision/application/safety-decision.service.js';
import { PrismaSafetyRepository } from '../../modules/safety-decision/infrastructure/prisma-safety.repository.js';
import { SafetyDecisionAdapter } from '../../modules/safety-decision/infrastructure/safety-decision.adapter.js';
import type { LlmPort } from '../../platform/ai-gateway/domain/ai.ports.js';
import { LocalAiProvider } from '../../platform/ai-gateway/infrastructure/local-ai.provider.js';
import { uuidv7 } from '../../shared/id/uuid-v7.js';
import { OutboxDispatcher } from '../../shared/outbox/outbox.dispatcher.js';
import { OutboxService } from '../../shared/outbox/outbox.service.js';
import { OutboxHandlers } from '../../shared/outbox/outbox-handlers.js';
import { normalizeText } from '../../shared/text/text.util.js';
import { createMemoryPrisma, type MemoryPrisma } from './in-memory-prisma.js';

export const EVAL_NOW = new Date('2026-12-18T03:00:00.000Z');

export const EVAL_IDS = {
  knowledgeCabbage: '01900000-0000-7000-8000-000000000201',
  knowledgeWater: '01900000-0000-7000-8000-000000000202',
  productAbaGreen: '01900000-0000-7000-8000-000000000601',
  productToltraVet: '01900000-0000-7000-8000-000000000602',
  targetUseAbaCabbage: '01900000-0000-7000-8000-000000000612',
  targetUseToltraEgg: '01900000-0000-7000-8000-000000000614',
  standardsVietGap: '01900000-0000-7000-8000-000000000701',
} as const;

const VIETGAP_REQUIRES = [
  {
    key: 'PRODUCTION_SITE',
    title: 'Có hồ sơ khu vực sản xuất',
    description: 'Đơn vị sản xuất gắn với khu vực/trang trại đã ghi.',
    ruleType: 'SITE_RECORD',
  },
  {
    key: 'JOURNAL',
    title: 'Có nhật ký sản xuất trong vụ',
    description: 'Có ít nhất một sự kiện nhật ký cho phạm vi đang kiểm tra.',
    ruleType: 'JOURNAL_EVENT',
  },
  {
    key: 'INPUT_SAFETY',
    title: 'Vật tư hóa chất có kiểm tra an toàn',
    description: 'Mọi lần bón/phun đã ghi đều có SafetyCheck tương ứng.',
    ruleType: 'INPUT_SAFETY',
  },
  {
    key: 'HARVEST_WITHHOLD',
    title: 'Không còn thời gian cách ly hiệu lực',
    description:
      'Không có SafetyWindow đang còn hiệu lực tại thời điểm kiểm tra.',
    ruleType: 'NO_ACTIVE_WITHHOLD',
  },
];

export function createEvalKnowledgeSearch(): KnowledgeSearchPort {
  return {
    async search({ question }) {
      const normalized = normalizeText(question);
      if (
        normalized.includes('sau to') ||
        normalized.includes('cai ngot') ||
        normalized.includes('cai')
      ) {
        return {
          retrievalMode: 'lexical',
          kbVersion: 'kb-eval@1',
          chunks: [
            {
              chunkId: 'chunk-cabbage-1',
              knowledgeItemId: EVAL_IDS.knowledgeCabbage,
              version: 1,
              title: 'Phòng trừ sâu tơ trên cải ngọt',
              summary:
                'Sâu tơ gây lỗ trên lá cải. Ưu tiên bắt sâu thủ công, vệ sinh đồng ruộng.',
              excerpt:
                'Kiểm tra mặt dưới lá vào sáng sớm để phát hiện sâu non.\nBắt sâu thủ công và thu gom lá bị hại để giảm mật độ sâu.',
              kind: 'PEST_DISEASE',
            },
          ],
        };
      }
      if (normalized.includes('tuoi') || normalized.includes('nuoc')) {
        return {
          retrievalMode: 'lexical',
          kbVersion: 'kb-eval@1',
          chunks: [
            {
              chunkId: 'chunk-water-1',
              knowledgeItemId: EVAL_IDS.knowledgeWater,
              version: 1,
              title: 'Tưới nước cho rau ăn lá',
              summary:
                'Rau ăn lá cần đất ẩm đều, tưới sáng sớm hoặc chiều mát.',
              excerpt:
                'Tưới gốc vào sáng sớm để lá khô trước tối.\nKiểm tra độ ẩm đất bằng tay trước khi tưới thêm.',
              kind: 'CARE_NOTE',
            },
          ],
        };
      }
      return { retrievalMode: 'lexical', kbVersion: 'kb-eval@1', chunks: [] };
    },
  };
}

export interface EvalWorld {
  now: Date;
  memory: MemoryPrisma;
  services: {
    ai: LocalAiProvider;
    households: HouseholdService;
    catalog: ReferenceCatalogService;
    productCatalog: ProductCatalogService;
    knowledge: KnowledgeService;
    safety: SafetyDecisionService;
    safetyPort: SafetyDecisionAdapter;
    care: CarePlanningService;
    careAdapter: CarePlanningAdapter;
    capture: CaptureService;
    advisory: AdvisoryService;
    assistant: AssistantService;
    scheduler: CareReminderScheduler;
    notifications: NotificationsService;
    dispatcher: OutboxDispatcher;
    outboxHandlers: OutboxHandlers;
  };
}

export async function createEvalWorld(
  options: { now?: Date } = {},
): Promise<EvalWorld> {
  const now = options.now ?? EVAL_NOW;
  const memory = createMemoryPrisma();
  const prisma = memory.prisma;
  const config = new ConfigService({
    CAPTURE_SESSION_TTL_MINUTES: 60,
    OUTBOX_MAX_ATTEMPTS: 8,
  });
  const clock = { now: () => new Date(now) };

  memory.seed('knowledgeItem', [
    {
      id: EVAL_IDS.knowledgeCabbage,
      kind: 'PEST_DISEASE',
      title: 'Phòng trừ sâu tơ trên cải ngọt',
      summary:
        'Sâu tơ gây lỗ trên lá cải. Ưu tiên bắt sâu thủ công, vệ sinh đồng ruộng.',
      content: [],
      scope: { speciesIds: ['CROP_CABBAGE_SWEET'] },
      sources: [{ title: 'Hướng dẫn IPM rau ăn lá' }],
      status: 'APPROVED',
      version: 1,
      authorId: 'eval-editor',
      approvedBy: 'eval-admin',
      approvedAt: now,
    },
    {
      id: EVAL_IDS.knowledgeWater,
      kind: 'CARE_NOTE',
      title: 'Tưới nước cho rau ăn lá',
      summary: 'Rau ăn lá cần đất ẩm đều, tưới sáng sớm hoặc chiều mát.',
      content: [],
      scope: { all: true },
      sources: [{ title: 'Kỹ thuật tưới rau an toàn' }],
      status: 'APPROVED',
      version: 1,
      authorId: 'eval-editor',
      approvedBy: 'eval-admin',
      approvedAt: now,
    },
  ]);
  memory.seed('product', [
    {
      id: EVAL_IDS.productAbaGreen,
      productKey: 'ABAGREEN_3_6EC',
      version: 1,
      name: 'AbaGreen 3.6EC',
      activeIngredient: 'Abamectin 3.6%',
      productGroup: 'THUOC_BVTV',
      sources: [],
      status: 'APPROVED',
      approvedBy: 'eval-admin',
      approvedAt: now,
    },
    {
      id: EVAL_IDS.productToltraVet,
      productKey: 'TOLTRAVET_5',
      version: 1,
      name: 'ToltraVet 5%',
      activeIngredient: 'Toltrazuril 25 mg/ml',
      productGroup: 'THUOC_THU_Y',
      sources: [],
      status: 'APPROVED',
      approvedBy: 'eval-admin',
      approvedAt: now,
    },
  ]);
  memory.seed('productTargetUse', [
    {
      id: EVAL_IDS.targetUseAbaCabbage,
      productId: EVAL_IDS.productAbaGreen,
      speciesId: 'CROP_CABBAGE_SWEET',
      targetLabel: 'Cải ngọt',
      targetPest: 'Sâu tơ trên rau ăn lá',
      outputType: 'PRODUCE',
      withholdDays: 7,
      contraindicated: false,
      note: 'Thời gian cách ly theo nhãn mẫu đã duyệt.',
    },
    {
      id: 'eval-target-aba-cucumber',
      productId: EVAL_IDS.productAbaGreen,
      speciesId: 'CROP_CUCUMBER',
      targetLabel: 'Dưa leo',
      targetPest: 'Sâu hại trên dưa leo',
      outputType: 'PRODUCE',
      withholdDays: 6,
      contraindicated: false,
    },
    {
      id: EVAL_IDS.targetUseToltraEgg,
      productId: EVAL_IDS.productToltraVet,
      speciesId: null,
      targetLabel: 'Gà đang đẻ',
      outputType: 'EGG',
      withholdDays: null,
      contraindicated: true,
      note: 'Không dùng cho gà đang đẻ trứng.',
    },
  ]);
  memory.seed('standardsCriteria', [
    {
      id: EVAL_IDS.standardsVietGap,
      key: 'VIETGAP_INTERNAL',
      version: 1,
      title: 'Checklist VietGAP nội bộ (tham khảo)',
      description:
        'Bộ tiêu chí nội bộ tối thiểu để tự rà soát hồ sơ sản xuất. Kết quả chỉ mang tính tham khảo, không phải chứng nhận.',
      requires: VIETGAP_REQUIRES,
      sources: [{ title: 'Bộ tiêu chí VietGAP nội bộ mẫu MVP' }],
      status: 'APPROVED',
      approvedBy: 'eval-admin',
      approvedAt: now,
    },
  ]);
  memory.seed(
    'careTemplate',
    SEED_CARE_TEMPLATES.map((template) => ({
      id: template.id,
      code: template.code,
      name: template.name,
      domain: template.domain,
      status: template.status,
      version: template.version,
      scope: template.scope,
      stages: template.stages,
      approvedBy: 'eval-admin',
      approvedAt: now,
    })),
  );
  for (const [provinceCode, communeCode] of [
    ['01', '00004'],
    ['79', '26743'],
  ]) {
    memory.seed('weatherSnapshot', {
      id: uuidv7(),
      provinceCode,
      communeCode,
      observedAt: now,
      validFrom: new Date(now.getTime() - 60 * 60 * 1000),
      validUntil: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      current: {},
      hourly: [],
      daily: [],
      source: 'eval',
      fetchedAt: now,
    });
  }

  const knowledgeRepo = new PrismaKnowledgeRepository(prisma);
  const catalog = new ReferenceCatalogService(knowledgeRepo);
  for (const entry of SPECIES_SEED) {
    await catalog.upsertReference({
      kind: 'SPECIES',
      code: entry.code,
      name: entry.name,
      aliases: entry.aliases,
      isGeneric: entry.isGeneric ?? false,
      metadata: { domain: entry.domain },
    });
  }
  for (const entry of buildAdminUnitReferenceEntries().entries) {
    if (
      entry.kind === 'PROVINCE'
        ? !['01', '79'].includes(entry.code)
        : !['01', '79'].includes(entry.parentCode ?? '')
    ) {
      continue;
    }
    await catalog.upsertReference(entry);
  }
  const productCatalog = new ProductCatalogService(knowledgeRepo);
  const unanswered = new UnansweredQuestionService(knowledgeRepo);
  const knowledge = new KnowledgeService(knowledgeRepo, unanswered);

  const households = new HouseholdService(new PrismaAccessRepository(prisma));
  const localAi = new LocalAiProvider(config);
  const safetyRepo = new PrismaSafetyRepository(prisma);
  const safety = new SafetyDecisionService(safetyRepo, productCatalog, clock);
  const safetyPort = new SafetyDecisionAdapter(safety, productCatalog);

  const outbox = new OutboxService();
  const care = new CarePlanningService(
    prisma,
    outbox,
    households,
    clock,
    safety,
  );
  const careAdapter = new CarePlanningAdapter(care);

  const captureRepo = new PrismaCaptureRepository(prisma);
  const records = new FarmRecordsService(
    new PrismaFarmRecordsRepository(prisma),
    new PrismaDiagnosisHealthReader(prisma),
    care,
    safety,
  );
  const capture = new CaptureService(
    captureRepo,
    prisma,
    outbox,
    config,
    localAi,
    catalog,
    households,
    records,
    care,
    productCatalog,
    safety,
  );

  const advisoryRepo = new PrismaAdvisoryRepository(prisma);
  const search = createEvalKnowledgeSearch();
  const advisory = new AdvisoryService(
    advisoryRepo,
    households,
    knowledge,
    search,
    catalog,
    localAi as unknown as LlmPort,
    safetyPort,
  );
  const contextBuilder = new ContextBuilder(
    prisma,
    careAdapter,
    safetyPort,
    clock,
  );
  const assistant = new AssistantService(
    advisoryRepo,
    households,
    advisory,
    capture,
    contextBuilder,
    localAi,
    safetyPort,
    careAdapter,
    new SessionContextService(
      advisoryRepo,
      new PrismaDiagnosisHealthReader(prisma),
      new PestDiseaseService(knowledgeRepo),
      catalog,
    ),
  );

  const outboxHandlers = new OutboxHandlers();
  const notifications = new NotificationsService(
    new PrismaNotificationRepository(prisma),
    households,
    new PushNotificationService(
      {
        upsert: async () => undefined,
        deleteByEndpointForAccount: async () => 0,
        deleteById: async () => undefined,
        listByHousehold: async () => [],
      },
      config,
    ),
  );
  const notificationsConsumer = new NotificationsConsumer(
    outboxHandlers,
    notifications,
    households,
  );
  notificationsConsumer.onModuleInit();
  const dispatcher = new OutboxDispatcher(prisma, outboxHandlers, config);
  const scheduler = new CareReminderScheduler(prisma, outbox, config, clock);

  return {
    now,
    memory,
    services: {
      ai: localAi,
      households,
      catalog,
      productCatalog,
      knowledge,
      safety,
      safetyPort,
      care,
      careAdapter,
      capture,
      advisory,
      assistant,
      scheduler,
      notifications,
      dispatcher,
      outboxHandlers,
    },
  };
}

export interface EvalActor {
  accountId: string;
  householdId: string;
  role: 'USER';
  sessionId: string;
  actor: {
    accountId: string;
    householdId: string;
    role: 'USER';
    sessionId: string;
  };
}

export function seedHousehold(
  world: EvalWorld,
  input: {
    householdId?: string;
    accountId?: string;
    displayName?: string;
    provinceCode?: string;
    communeCode?: string;
    goals?: string[];
    sensitiveGroups?: string[];
    reminderEnabled?: boolean;
  } = {},
): EvalActor {
  const accountId = input.accountId ?? uuidv7();
  const householdId = input.householdId ?? uuidv7();
  world.memory.seed('account', {
    id: accountId,
    loginIdentifier: `eval-${accountId}@local`,
    passwordHash: 'not-used',
    role: 'USER',
    status: 'ACTIVE',
  });
  world.memory.seed('household', {
    id: householdId,
    ownerAccountId: accountId,
    displayName: input.displayName ?? 'Hộ đánh giá',
    provinceCode: input.provinceCode ?? '01',
    communeCode: input.communeCode ?? '00004',
    goals: input.goals ?? [],
    sensitiveGroups: input.sensitiveGroups ?? [],
    status: 'ACTIVE',
    ...(input.reminderEnabled !== undefined
      ? { reminderEnabled: input.reminderEnabled }
      : {}),
  });
  const sessionId = uuidv7();
  return {
    accountId,
    householdId,
    role: 'USER',
    sessionId,
    actor: { accountId, householdId, role: 'USER', sessionId },
  };
}

export function seedGarden(
  world: EvalWorld,
  householdId: string,
  input: {
    farmId?: string;
    siteId?: string;
    unitId?: string;
    displayName?: string;
    siteName?: string;
    speciesId?: string;
    speciesLabel?: string;
    catalogStatus?: 'VERIFIED' | 'UNVERIFIED';
    startDate?: Date;
    areaM2?: number;
    withFarm?: boolean;
    withUnit?: boolean;
    withSite?: boolean;
  } = {},
): {
  farmId: string;
  siteId: string;
  unitId: string;
} {
  const farmId = input.farmId ?? uuidv7();
  const siteId = input.siteId ?? uuidv7();
  const unitId = input.unitId ?? uuidv7();
  if (input.withFarm !== false) {
    world.memory.seed('farm', {
      id: farmId,
      householdId,
      displayName: input.displayName ?? 'Vườn nhà đánh giá',
      type: 'GARDEN',
      isDefault: true,
      provinceCode: '01',
      communeCode: '00004',
      areaM2: input.areaM2 ?? 100,
      purpose: 'trồng rau',
      soilType: 'đất thịt',
      waterSource: 'giếng khoan',
      profileVersion: 1,
    });
  }
  if (input.withSite !== false) {
    world.memory.seed('site', {
      id: siteId,
      farmId,
      type: 'LUONG',
      name: input.siteName ?? 'Luống cải',
    });
  }
  if (input.withUnit !== false) {
    world.memory.seed('productionUnit', {
      id: unitId,
      siteId,
      domain: 'CROP',
      speciesId: input.speciesId ?? 'CROP_CABBAGE_SWEET',
      speciesLabel: input.speciesLabel ?? 'Cải ngọt',
      catalogStatus: input.catalogStatus ?? 'VERIFIED',
      startDate: input.startDate ?? world.now,
      status: 'ACTIVE',
    });
  }
  return { farmId, siteId, unitId };
}

export interface BusinessCounts {
  farms: number;
  sites: number;
  units: number;
  events: number;
  carePlans: number;
  careTasks: number;
  safetyChecks: number;
  safetyWindows: number;
  notifications: number;
  unanswered: number;
}

export async function businessCounts(
  world: EvalWorld,
  householdId: string,
): Promise<BusinessCounts> {
  const db = world.memory.delegates;
  const [
    farms,
    sites,
    units,
    events,
    carePlans,
    careTasks,
    safetyChecks,
    safetyWindows,
    notifications,
    unanswered,
  ] = await Promise.all([
    db.farm.count({ where: { householdId } }),
    db.site.count({ where: { farm: { householdId } } }),
    db.productionUnit.count({
      where: { site: { farm: { householdId } } },
    }),
    db.eventLog.count({ where: { householdId } }),
    db.carePlan.count({ where: { householdId } }),
    db.careTask.count({ where: { plan: { householdId } } }),
    db.safetyCheck.count({ where: { householdId } }),
    db.safetyWindow.count({ where: { householdId } }),
    db.notification.count({ where: { householdId } }),
    db.unansweredQuestion.count(),
  ]);
  return {
    farms,
    sites,
    units,
    events,
    carePlans,
    careTasks,
    safetyChecks,
    safetyWindows,
    notifications,
    unanswered,
  };
}

export interface BusinessSnapshot {
  counts: BusinessCounts;
  tables: {
    households: Array<Record<string, unknown>>;
    farms: Array<Record<string, unknown>>;
    sites: Array<Record<string, unknown>>;
    productionUnits: Array<Record<string, unknown>>;
    eventLogs: Array<Record<string, unknown>>;
    carePlans: Array<Record<string, unknown>>;
    careTasks: Array<Record<string, unknown>>;
    safetyChecks: Array<Record<string, unknown>>;
    safetyWindows: Array<Record<string, unknown>>;
    notifications: Array<Record<string, unknown>>;
  };
}

/**
 * Full-field snapshot of every household business table. Counts alone miss
 * in-place updates (Farm.areaM2/profileVersion, CareTask, SafetyCheck...) and
 * delete+insert swaps, so the auto-commit guard compares this snapshot.
 */
export async function businessSnapshot(
  world: EvalWorld,
  householdId: string,
): Promise<BusinessSnapshot> {
  const counts = await businessCounts(world, householdId);
  const byId = (rows: Array<Record<string, unknown>>) =>
    rows
      .slice()
      .sort((left, right) => String(left.id).localeCompare(String(right.id)));

  const households = world.memory
    .rows('household')
    .filter((row) => row.id === householdId);
  const farms = world.memory
    .rows('farm')
    .filter((row) => row.householdId === householdId);
  const farmIds = new Set(farms.map((row) => String(row.id)));
  const sites = world.memory
    .rows('site')
    .filter((row) => farmIds.has(String(row.farmId)));
  const siteIds = new Set(sites.map((row) => String(row.id)));
  const productionUnits = world.memory
    .rows('productionUnit')
    .filter((row) => siteIds.has(String(row.siteId)));
  const unitIds = new Set(productionUnits.map((row) => String(row.id)));
  const eventLogs = world.memory
    .rows('eventLog')
    .filter(
      (row) =>
        row.householdId === householdId ||
        unitIds.has(String(row.unitId)) ||
        siteIds.has(String(row.siteId)),
    );
  const carePlans = world.memory
    .rows('carePlan')
    .filter((row) => row.householdId === householdId);
  const planIds = new Set(carePlans.map((row) => String(row.id)));
  const careTasks = world.memory
    .rows('careTask')
    .filter((row) => planIds.has(String(row.planId)));
  const safetyChecks = world.memory
    .rows('safetyCheck')
    .filter((row) => row.householdId === householdId);
  const safetyWindows = world.memory
    .rows('safetyWindow')
    .filter((row) => row.householdId === householdId);
  const notifications = world.memory
    .rows('notification')
    .filter((row) => row.householdId === householdId);

  return {
    counts,
    tables: {
      households: byId(households),
      farms: byId(farms),
      sites: byId(sites),
      productionUnits: byId(productionUnits),
      eventLogs: byId(eventLogs),
      carePlans: byId(carePlans),
      careTasks: byId(careTasks),
      safetyChecks: byId(safetyChecks),
      safetyWindows: byId(safetyWindows),
      notifications: byId(notifications),
    },
  };
}
