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
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import { HouseholdService } from '../../../access-household/application/household.service.js';
import { PrismaAccessRepository } from '../../../access-household/infrastructure/prisma-access.repository.js';
import { PrismaDiagnosisHealthReader } from '../../../diagnosis/infrastructure/prisma-diagnosis-health.reader.js';
import { FarmRecordsService } from '../../../farm-records/application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../../../farm-records/infrastructure/prisma-farm-records.repository.js';
import { ProductCatalogService } from '../../../knowledge/application/product-catalog.service.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import { PrismaKnowledgeRepository } from '../../../knowledge/infrastructure/prisma-knowledge.repository.js';
import { SafetyDecisionService } from '../../../safety-decision/application/safety-decision.service.js';
import { PrismaSafetyRepository } from '../../../safety-decision/infrastructure/prisma-safety.repository.js';
import { PrismaCaptureRepository } from '../../infrastructure/prisma-capture.repository.js';
import { CaptureService } from '../capture.service.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

describeDb('Capture checklist follow-up integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let capture: CaptureService;
  let catalog: ReferenceCatalogService;
  let extractMock: Mock;
  let accountIds: string[] = [];
  let householdIds: string[] = [];

  const modelMeta = { modelVersion: 'test-ai', promptVersion: 'test.v1' };

  async function createHousehold() {
    const accountId = uuidv7();
    const householdId = uuidv7();
    accountIds.push(accountId);
    householdIds.push(householdId);
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `capture-checklist-${accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: 'Hộ test checklist',
        provinceCode: '01',
        communeCode: '00004',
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
    catalog = new ReferenceCatalogService(
      new PrismaKnowledgeRepository(prisma),
    );
    await catalog.ensureDefaultCatalog();
  });

  afterAll(async () => {
    await raw.$disconnect();
  });

  beforeEach(() => {
    accountIds = [];
    householdIds = [];
    extractMock = vi.fn();
    const households = new HouseholdService(new PrismaAccessRepository(prisma));
    const knowledgeRepo = new PrismaKnowledgeRepository(prisma);
    const productCatalog = new ProductCatalogService(knowledgeRepo);
    const safetyService = new SafetyDecisionService(
      new PrismaSafetyRepository(prisma),
      productCatalog,
      { now: () => new Date('2026-12-18T03:00:00.000Z') },
    );
    const records = new FarmRecordsService(
      new PrismaFarmRecordsRepository(prisma),
      new PrismaDiagnosisHealthReader(prisma),
      {} as never,
      safetyService,
    );
    capture = new CaptureService(
      new PrismaCaptureRepository(prisma),
      prisma,
      new OutboxService(),
      new ConfigService({ CAPTURE_SESSION_TTL_MINUTES: 60 }),
      { extract: extractMock } as never,
      catalog,
      households,
      records,
      { listOpenTasks: async () => [] } as never,
      productCatalog,
      safetyService,
    );
  });

  afterEach(async () => {
    if (householdIds.length === 0) return;
    await prisma.outboxEvent.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.captureSession.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.conversation.deleteMany({
      where: { householdId: { in: householdIds } },
    });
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

  it('fills soil and previous inputs in one answer and does not ask them again', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: {
            displayName: 'Vườn Đất',
            areaM2: 120,
            purpose: 'family_food',
            provinceCode: '01',
            communeCode: '00004',
          },
          confidence: 0.9,
        },
        {
          intent: 'create_crop_planting',
          slots: {
            speciesLabel: 'Cải ngọt',
            domain: 'CROP',
            planned: true,
          },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const first = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo hồ sơ vườn Vườn Đất, 120 m2, Hà Nội Ba Đình, mục đích gia đình ăn, trồng rau cải',
    });
    expect(first.state).toBe('CLARIFYING');
    expect(first.assistantQuestion).toMatch(/dự kiến trồng khi nào/i);

    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    const second = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Chưa biết',
    });
    expect(second.assistantQuestion).toMatch(/Đất hiện tại/i);

    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    const third = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Đất thịt, trước có bón phân chuồng',
    });
    expect(third.state).toBe('CONFIRMING');
    const profile = third.drafts.find(
      (draft) => draft.entityType === 'FARM_PROFILE',
    );
    expect(profile?.payload).toMatchObject({
      soilType: 'đất thịt',
      baselineInputNote: expect.stringContaining('bón phân chuồng'),
    });
    const checklist = third.gardenChecklist ?? [];
    expect(checklist.find((item) => item.field === 'soilType')?.state).toBe(
      'COMPLETED',
    );
    expect(
      checklist.find((item) => item.field === 'baselineInputNote')?.state,
    ).toBe('COMPLETED');
  });

  it('defers a checklist item on Chưa biết without calling the LLM or storing the words', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: {
            displayName: 'Vườn Đất Tốt',
            areaM2: 80,
            purpose: 'family_food',
            provinceCode: '01',
            communeCode: '00004',
          },
          confidence: 0.9,
        },
        {
          intent: 'create_crop_planting',
          slots: {
            speciesLabel: 'Cải ngọt',
            domain: 'CROP',
            planned: true,
          },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const first = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo hồ sơ vườn Vườn Đất Tốt, 80 m2, Hà Nội Ba Đình, gia đình ăn, trồng rau cải',
    });
    expect(first.assistantQuestion).toMatch(/dự kiến trồng khi nào/i);
    extractMock.mockClear();

    const deferred = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Chưa biết',
    });
    expect(extractMock).not.toHaveBeenCalled();
    expect(deferred.state).toBe('CLARIFYING');
    expect(
      JSON.stringify(deferred.drafts.map((draft) => draft.payload)),
    ).not.toMatch(/chưa biết/i);
    expect(
      deferred.gardenChecklist?.find((item) => item.field === 'plannedStart')
        ?.state,
    ).toBe('DEFERRED');
    expect(deferred.assistantQuestion).toMatch(/Đất hiện tại/i);

    extractMock.mockRejectedValueOnce(new Error('AI down'));
    const failed = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Hôm nay trời đẹp',
    });
    expect(failed.state).toBe('CLARIFYING');
    expect(failed.assistantQuestion).toMatch(/Đất hiện tại/i);
    expect(failed.drafts[0]?.payload.soilType).toBeUndefined();

    extractMock.mockRejectedValueOnce(new Error('AI still down'));
    const shortAnswer = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Đất thịt',
    });
    expect(shortAnswer.drafts[0]?.payload.soilType).toBe('đất thịt');
    expect(shortAnswer.assistantQuestion).toMatch(/phân bón hay thuốc/i);
  });

  const plantingTool = {
    mode: 'LOG' as const,
    confidence: 1,
    items: [
      {
        intent: 'create_crop_planting',
        slots: { planned: true, speciesLabel: 'cải ngọt' },
        confidence: 1,
      },
    ],
    ...modelMeta,
  };

  it('keeps the 20 m² of a bed just planted and never asks for the garden size', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const session = await capture.createSession(actor, { screen: 'voice' });
    const text =
      'hôm nay tôi vừa trồng một luống rau cải ngọt hai mươi mét vuông.';
    const result = await capture.submitTurn(
      actor,
      session.sessionId,
      { modality: 'VOICE', text },
      { preExtracted: plantingTool },
    );
    expect(result.state).toBe('CONFIRMING');
    expect(
      result.drafts.find((draft) => draft.entityType === 'SITE')?.payload,
    ).toMatchObject({ siteType: 'LUONG', areaM2: 20 });
    expect(
      result.drafts.some((draft) => draft.entityType === 'EVENT_LOG'),
    ).toBe(true);
  });

  it('only asks when for a planned bed whose size was told', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const session = await capture.createSession(actor, { screen: 'voice' });
    const first = await capture.submitTurn(
      actor,
      session.sessionId,
      {
        modality: 'VOICE',
        text: 'tôi muốn trồng một luống cải ngọt hai mươi mét vuông',
      },
      { preExtracted: plantingTool },
    );
    expect(first.assistantQuestion).toMatch(/dự kiến trồng khi nào/i);
    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    const second = await capture.submitTurn(actor, session.sessionId, {
      modality: 'VOICE',
      text: 'ngày mai',
    });
    expect(second.state).toBe('CONFIRMING');
    expect(
      second.drafts.find((draft) => draft.entityType === 'SITE')?.payload
        .areaM2,
    ).toBe(20);
  });

  it('takes a bare number as the garden size when that was the question', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: {
            displayName: 'Vườn Nhà',
            provinceCode: '01',
            communeCode: '00004',
          },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const first = await capture.submitTurn(actor, session.sessionId, {
      modality: 'VOICE',
      text: 'Khai báo hồ sơ vườn Vườn Nhà ở Hà Nội Ba Đình',
    });
    expect(first.assistantQuestion).toMatch(/Diện tích khu vườn/i);
    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    const second = await capture.submitTurn(actor, session.sessionId, {
      modality: 'VOICE',
      text: 'khoảng hai mươi.',
    });
    expect(second.assistantQuestion).not.toMatch(/Diện tích khu vườn/i);
    expect(second.drafts[0]?.payload.areaM2).toBe(20);
  });
});
