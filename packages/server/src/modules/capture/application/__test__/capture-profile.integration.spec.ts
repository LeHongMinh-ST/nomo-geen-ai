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
import { LocalAiProvider } from '../../../ai-gateway/infrastructure/local-ai.provider.js';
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

describeDb('Capture farm profile + memory integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let capture: CaptureService;
  let records: FarmRecordsService;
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
        loginIdentifier: `capture-profile-${accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: 'Hộ test hồ sơ',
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
    records = new FarmRecordsService(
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

  async function declareDefaultProfile(actor: {
    householdId: string;
    accountId: string;
  }) {
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: {
            displayName: 'Vườn Test',
            areaM2: 100,
            soilType: 'đất thịt',
          },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    let turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo hồ sơ vườn ở Hà Nội, Ba Đình',
    });
    // Optional checklist fields are asked one by one; review jumps to the card.
    if (turn.state !== 'CONFIRMING') {
      expect(turn.assistantQuestion).toMatch(/cây|con/i);
      turn = await capture.submitTurn(actor, session.sessionId, {
        modality: 'TEXT',
        text: 'Xem bản nháp',
      });
    }
    expect(turn.state).toBe('CONFIRMING');
    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: turn.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    const ref = commit.createdRefs.find(
      (item) => item.entityType === 'FARM_PROFILE',
    );
    if (!ref) throw new Error('Missing FARM_PROFILE ref');
    return ref.id as string;
  }

  it('keeps location missing when the spoken ward is unknown and never guesses', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const session = await capture.createSession(actor, { screen: 'voice' });
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: { displayName: 'Vườn Uy Nỗ', areaM2: 120 },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Vườn nhà tôi ở Uy Nỗ, Hà Nội, diện tích 120 m2',
    });
    expect(turn.state).toBe('CLARIFYING');
    expect(turn.assistantQuestion).toMatch(/tỉnh|xã/i);
    const draft = turn.drafts[0];
    if (!draft) throw new Error('Missing draft');
    expect(draft.missingRequired).toContain('location');
    expect(draft.payload).toMatchObject({
      displayName: 'Vườn Uy Nỗ',
      areaM2: 120,
    });
    expect(draft.payload.provinceCode).toBeUndefined();
    expect(draft.payload.communeCode).toBeUndefined();
    expect(
      (draft.fieldProvenance as Array<{ path: string }>).map(
        (entry) => entry.path,
      ),
    ).not.toEqual(expect.arrayContaining(['provinceCode', 'communeCode']));
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);
  });

  it('takes a spoken correction at the card into the draft being shown', async () => {
    const actor = await createHousehold();
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: { displayName: 'Vườn Test', areaM2: 20, soilType: 'đất thịt' },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    let shown = await capture.submitTurn(actor, session.sessionId, {
      modality: 'VOICE',
      text: 'Khai báo hồ sơ vườn ở Hà Nội, Ba Đình, hai mươi mét vuông',
    });
    if (shown.state !== 'CONFIRMING') {
      shown = await capture.submitTurn(actor, session.sessionId, {
        modality: 'TEXT',
        text: 'Xem bản nháp',
      });
    }
    expect(shown.state).toBe('CONFIRMING');
    // The model reads the bare number as an edit of some other plot.
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'update_production_unit',
          slots: { areaM2: 30 },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const fixed = await capture.submitTurn(actor, session.sessionId, {
      modality: 'VOICE',
      text: 'Không phải, ba mươi mét vuông',
    });
    expect(fixed.state).toBe('CONFIRMING');
    expect(fixed.draftVersion).toBe(shown.draftVersion + 1);
    expect(fixed.drafts).toHaveLength(1);
    expect(fixed.drafts[0]?.payload).toMatchObject({
      displayName: 'Vườn Test',
      areaM2: 30,
    });
  });

  it('asks for missing fields, edits fields with provenance, and commits profile only after confirmation', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const conversationId = uuidv7();
    await prisma.conversation.create({
      data: { id: conversationId, householdId: h.householdId, context: {} },
    });
    const session = await capture.createSession(actor, {
      screen: 'voice',
      conversationId,
    });
    expect(session.conversationId).toBe(conversationId);

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: { areaM2: 200, soilType: 'đất thịt', purpose: 'trồng rau' },
          confidence: 0.92,
        },
      ],
      ...modelMeta,
    });
    const first = await capture.submitTurn(actor, session.sessionId, {
      clientTurnId: 'profile-t1',
      modality: 'TEXT',
      text: 'Khai báo hồ sơ vườn: tên vườn Nhà Lan, diện tích 200 m2, đất thịt, mục đích trồng rau',
    });
    expect(extractMock).toHaveBeenCalledTimes(1);
    expect(extractMock).toHaveBeenCalledWith(expect.any(String), {
      householdId: h.householdId,
      conversationId,
      policyVersion: 'capture.policy.v1',
      kbVersion: 'none',
    });
    expect(first.state).toBe('CLARIFYING');
    expect(first.assistantQuestion).toMatch(/tỉnh|xã/i);
    expect(first.drafts).toHaveLength(1);
    const draft = first.drafts[0];
    if (!draft) throw new Error('Missing draft');
    expect(draft).toMatchObject({
      operation: 'CREATE',
      entityType: 'FARM_PROFILE',
    });
    expect(draft.payload).toMatchObject({
      displayName: 'Nhà Lan',
      areaM2: 200,
      soilType: 'đất thịt',
      purpose: 'trồng rau',
    });
    expect(draft.missingRequired).toContain('location');
    const firstProvenance = draft.fieldProvenance as Array<{
      path: string;
      source: string;
    }>;
    for (const path of ['displayName', 'areaM2', 'soilType', 'purpose']) {
      expect(
        firstProvenance.find((entry) => entry.path === path),
      ).toMatchObject({ path, source: 'user_text' });
    }
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);

    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    const second = await capture.submitTurn(actor, session.sessionId, {
      clientTurnId: 'profile-t2',
      modality: 'TEXT',
      text: 'Hà Nội, Ba Đình',
    });
    expect(extractMock).toHaveBeenCalledTimes(2);
    expect(second.state).toBe('CLARIFYING');
    expect(second.assistantQuestion).toMatch(/cây|con/i);
    const reviewed = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Xem bản nháp',
    });
    expect(reviewed.state).toBe('CONFIRMING');
    const located = reviewed.drafts[0];
    if (!located) throw new Error('Missing located draft');
    expect(located.payload).toMatchObject({
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(located.missingRequired).toEqual([]);
    expect(
      (located.fieldProvenance as Array<{ path: string }>).map(
        (entry) => entry.path,
      ),
    ).toEqual(expect.arrayContaining(['provinceCode', 'communeCode']));
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);

    const corrected = await capture.correctField(actor, session.sessionId, {
      draftId: located.draftId,
      path: 'displayName',
      value: 'Vườn Nhà Lan',
      source: 'user_text',
    });
    expect(corrected.state).toBe('CONFIRMING');
    expect(corrected.draftVersion).toBe(reviewed.draftVersion + 1);
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);

    const refreshedDraft = corrected.drafts[0];
    if (!refreshedDraft) throw new Error('Missing corrected draft');
    const confirmed = await capture.correctField(actor, session.sessionId, {
      draftId: refreshedDraft.draftId,
      path: 'areaM2',
      value: 250,
      source: 'user_text',
    });
    expect(confirmed.draftVersion).toBe(corrected.draftVersion + 1);

    const idempotencyKey = `idem-${uuidv7()}`;
    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: confirmed.draftVersion,
      idempotencyKey,
    });
    expect(commit.status).toBe('COMMITTED');
    const ref = commit.createdRefs.find(
      (item) => item.entityType === 'FARM_PROFILE',
    );
    if (!ref) throw new Error('Missing FARM_PROFILE ref');
    const farm = await prisma.farm.findUniqueOrThrow({
      where: { id: ref.id },
    });
    expect(farm).toMatchObject({
      householdId: h.householdId,
      displayName: 'Vườn Nhà Lan',
      areaM2: 250,
      soilType: 'đất thịt',
      purpose: 'trồng rau',
      provinceCode: '01',
      communeCode: '00004',
      profileVersion: 1,
      updatedBy: h.accountId,
    });
    const provenance = farm.profileProvenance as Array<{
      path: string;
      value: unknown;
      source: string;
      status: string;
    }>;
    for (const path of [
      'displayName',
      'areaM2',
      'soilType',
      'purpose',
      'provinceCode',
      'communeCode',
    ]) {
      expect(provenance.find((entry) => entry.path === path)).toBeDefined();
    }
    expect(
      provenance.find((entry) => entry.path === 'displayName'),
    ).toMatchObject({
      value: 'Vườn Nhà Lan',
      source: 'user_text',
      status: 'confirmed',
    });
    expect(provenance.find((entry) => entry.path === 'areaM2')).toMatchObject({
      value: 250,
    });
    expect(
      provenance.find((entry) => entry.path === 'provinceCode'),
    ).toMatchObject({ value: '01', source: 'user_text' });

    const retry = await capture.confirm(actor, session.sessionId, {
      draftVersion: confirmed.draftVersion,
      idempotencyKey,
    });
    expect(retry.commitId).toBe(commit.commitId);
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(1);

    const profile = await records.getProfile(h.householdId);
    expect(profile.farm).toMatchObject({
      id: farm.id,
      displayName: 'Vườn Nhà Lan',
      areaM2: 250,
      soilType: 'đất thịt',
      purpose: 'trồng rau',
      waterSource: null,
      profileVersion: 1,
    });
    expect(profile.farm?.location).toEqual({
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(profile.sites).toEqual([]);
    expect(profile.care).toEqual([]);
    expect(profile.plan).toMatchObject({ available: false, items: [] });
    expect(profile.health).toMatchObject({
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
    });
    expect(profile.safety).toMatchObject({
      available: true,
      profile: null,
      items: [],
      windows: [],
      latestCheck: null,
    });
  });

  it('updates the existing active farm instead of creating a hidden second farm on declare', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const existingFarmId = uuidv7();
    await prisma.farm.create({
      data: {
        id: existingFarmId,
        householdId: h.householdId,
        displayName: 'Trang trại nhà',
        provinceCode: '01',
        communeCode: '00004',
        type: 'GARDEN',
        status: 'ACTIVE',
        isDefault: true,
        profileVersion: 1,
      },
    });

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'declare_farm_profile',
          slots: { displayName: 'Vườn Nhà Lan', areaM2: 200 },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo hồ sơ vườn nhà tôi: tên vườn là Vườn Nhà Lan, diện tích 200 m2',
    });
    expect(turn.state).toBe('CONFIRMING');
    const draft = turn.drafts[0];
    if (!draft) throw new Error('Missing draft');
    expect(draft).toMatchObject({
      operation: 'UPDATE',
      entityType: 'FARM_PROFILE',
      targetId: existingFarmId,
      baseVersion: 1,
    });
    expect(draft.payload.intent).toBe('update_farm_profile');
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(1);

    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: turn.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    expect(commit.status).toBe('COMMITTED');
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(1);
    const updated = await prisma.farm.findUniqueOrThrow({
      where: { id: existingFarmId },
    });
    expect(updated).toMatchObject({
      displayName: 'Vườn Nhà Lan',
      areaM2: 200,
      profileVersion: 2,
      updatedBy: h.accountId,
    });
    const provenance = updated.profileProvenance as Array<{
      path: string;
      value: unknown;
      updatedBy?: string;
    }>;
    expect(provenance.find((entry) => entry.path === 'areaM2')).toMatchObject({
      value: 200,
      updatedBy: h.accountId,
    });
    const profile = await records.getProfile(h.householdId);
    expect(profile.farm).toMatchObject({
      id: existingFarmId,
      displayName: 'Vườn Nhà Lan',
      areaM2: 200,
      profileVersion: 2,
    });

    // A stray CREATE draft cannot create a second farm for the household.
    await expect(
      prisma.$transaction((tx) =>
        records.commitCaptureBundle(tx, {
          sessionId: session.sessionId,
          householdId: h.householdId,
          actorId: h.accountId,
          source: 'VOICE_CAPTURE',
          location: { provinceCode: '01', communeCode: '00004' },
          drafts: [
            {
              id: uuidv7(),
              entityType: 'FARM_PROFILE',
              operation: 'CREATE',
              payload: {
                intent: 'declare_farm_profile',
                displayName: 'Vườn trùng',
                provinceCode: '01',
                communeCode: '00004',
              },
              fieldProvenance: [],
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: 'FARM_PROFILE_ALREADY_EXISTS' });
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(1);
  });

  it('asks to declare a new profile when update_farm_profile has no farm and handles a yes reply', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const session = await capture.createSession(actor, { screen: 'voice' });

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'update_farm_profile',
          slots: { areaM2: 150 },
          confidence: 0.88,
        },
      ],
      ...modelMeta,
    });
    const first = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Cập nhật hồ sơ vườn: diện tích 150 m2',
    });
    expect(first.state).toBe('CLARIFYING');
    expect(first.assistantQuestion).toMatch(/chưa có hồ sơ/i);
    expect(first.drafts[0]?.missingRequired).toEqual(['profile']);
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);

    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    const yes = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Có',
    });
    expect(yes.state).toBe('CLARIFYING');
    expect(yes.assistantQuestion).toMatch(/đặt tên hồ sơ vườn/i);
    const converted = yes.drafts[0];
    if (!converted) throw new Error('Missing converted draft');
    expect(converted).toMatchObject({
      operation: 'CREATE',
      entityType: 'FARM_PROFILE',
    });
    expect(converted.targetId).toBeNull();
    expect(converted.baseVersion).toBeNull();
    expect(converted.payload.intent).toBe('declare_farm_profile');
    expect(converted.payload.areaM2).toBe(150);
    expect(converted.missingRequired).toEqual(
      expect.arrayContaining(['farmName', 'location']),
    );
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);

    // A full sentence must not be stored verbatim as the farm name; its
    // location can still be captured.
    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    const sentence = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Vườn nhà Lan ở Hà Nội, Ba Đình',
    });
    expect(sentence.state).toBe('CLARIFYING');
    expect(sentence.drafts[0]?.payload.displayName).toBeUndefined();
    expect(sentence.drafts[0]?.payload).toMatchObject({
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(sentence.assistantQuestion).toMatch(/đặt tên hồ sơ vườn/i);

    extractMock.mockResolvedValueOnce({ items: [], ...modelMeta });
    let named = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Tên vườn là Vườn Nhà Lan',
    });
    expect(named.state).toBe('CLARIFYING');
    expect(named.drafts[0]?.payload.displayName).toBe('Vườn Nhà Lan');
    named = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Xem bản nháp',
    });
    expect(named.state).toBe('CONFIRMING');

    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: named.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    expect(commit.status).toBe('COMMITTED');
    const farm = await prisma.farm.findFirstOrThrow({
      where: { householdId: h.householdId },
    });
    expect(farm).toMatchObject({
      displayName: 'Vườn Nhà Lan',
      areaM2: 150,
      provinceCode: '01',
      communeCode: '00004',
      isDefault: true,
    });
  });

  it('commits update_farm_profile with baseVersion and rejects stale baseVersion with 409', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const farmId = await declareDefaultProfile(actor);

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'update_farm_profile',
          slots: { areaM2: 180, waterSource: 'giếng khoan' },
          confidence: 0.88,
        },
      ],
      ...modelMeta,
    });
    const updateSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    const updateTurn = await capture.submitTurn(
      actor,
      updateSession.sessionId,
      {
        modality: 'TEXT',
        text: 'Cập nhật hồ sơ vườn: diện tích 180 m2, nguồn nước giếng khoan',
      },
    );
    expect(updateTurn.state).toBe('CONFIRMING');
    const updateDraft = updateTurn.drafts[0];
    if (!updateDraft) throw new Error('Missing update draft');
    expect(updateDraft).toMatchObject({
      operation: 'UPDATE',
      entityType: 'FARM_PROFILE',
      targetId: farmId,
      baseVersion: 1,
    });
    expect(
      (await prisma.farm.findUniqueOrThrow({ where: { id: farmId } })).areaM2,
    ).toBe(100);

    const updatedCommit = await capture.confirm(
      actor,
      updateSession.sessionId,
      {
        draftVersion: updateTurn.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      },
    );
    expect(updatedCommit.status).toBe('COMMITTED');
    const afterUpdate = await prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
    });
    expect(afterUpdate).toMatchObject({
      areaM2: 180,
      waterSource: 'giếng khoan',
      profileVersion: 2,
      updatedBy: h.accountId,
    });
    const provenance = afterUpdate.profileProvenance as Array<{
      path: string;
      value: unknown;
      updatedBy?: string;
    }>;
    expect(provenance.find((entry) => entry.path === 'areaM2')).toMatchObject({
      value: 180,
      updatedBy: h.accountId,
    });
    expect(
      provenance.find((entry) => entry.path === 'waterSource'),
    ).toMatchObject({ value: 'giếng khoan' });
    expect(
      provenance.find((entry) => entry.path === 'displayName'),
    ).toMatchObject({ value: 'Vườn Test' });

    // Concurrent PATCH bumps version to 3 before capture confirm.
    const patched = await records.patchProfile(h.householdId, h.accountId, {
      profileVersion: 2,
      purpose: 'cung cấp rau',
    });
    expect(patched.profileVersion).toBe(3);

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'update_farm_profile',
          slots: { areaM2: 190 },
          confidence: 0.88,
        },
      ],
      ...modelMeta,
    });
    const staleSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    const staleTurn = await capture.submitTurn(actor, staleSession.sessionId, {
      modality: 'TEXT',
      text: 'Cập nhật hồ sơ vườn: diện tích 190 m2',
    });
    expect(staleTurn.drafts[0]?.baseVersion).toBe(3);
    // Force the draft to carry the previous baseVersion as if edited offline.
    await prisma.entityDraft.updateMany({
      where: { sessionId: staleSession.sessionId },
      data: { baseVersion: 2 },
    });
    await expect(
      capture.confirm(actor, staleSession.sessionId, {
        draftVersion: staleTurn.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      }),
    ).rejects.toMatchObject({
      code: 'PROFILE_VERSION_CONFLICT',
      httpStatus: 409,
      details: { currentVersion: 3, expectedVersion: 2 },
    });
    const afterStale = await prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
    });
    expect(afterStale.areaM2).toBe(180);
    expect(afterStale.purpose).toBe('cung cấp rau');
    expect(afterStale.profileVersion).toBe(3);
    expect(
      await prisma.captureCommit.count({
        where: { sessionId: staleSession.sessionId },
      }),
    ).toBe(0);
    expect(
      (
        await prisma.captureSession.findUniqueOrThrow({
          where: { id: staleSession.sessionId },
        })
      ).state,
    ).toBe('CONFIRMING');
  });

  it('calls ai.extract once per turn and derives VERIFIED/UNVERIFIED from catalog', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'create_crop_planting',
          slots: { siteType: 'LUONG', areaM2: 12 },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const planting = await capture.createSession(actor, { screen: 'voice' });
    const plantingTurn = await capture.submitTurn(actor, planting.sessionId, {
      modality: 'TEXT',
      text: 'Hôm nay trồng 1 luống cải ngọt 12 m2',
    });
    expect(extractMock).toHaveBeenCalledTimes(1);
    expect(plantingTurn.state).toBe('CONFIRMING');
    const unitDraft = plantingTurn.drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    expect(unitDraft?.payload).toMatchObject({
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
      catalogStatus: 'VERIFIED',
    });
    const plantingCommit = await capture.confirm(actor, planting.sessionId, {
      draftVersion: plantingTurn.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    expect(plantingCommit.status).toBe('COMMITTED');
    const unitRef = plantingCommit.createdRefs.find(
      (ref) => ref.entityType === 'PRODUCTION_UNIT',
    );
    if (!unitRef) throw new Error('Missing unit ref');
    const verifiedUnit = await prisma.productionUnit.findUniqueOrThrow({
      where: { id: unitRef.id },
    });
    expect(verifiedUnit.catalogStatus).toBe('VERIFIED');

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'create_crop_planting',
          slots: { speciesLabel: 'Cây lạ', siteType: 'VUON' },
          confidence: 0.82,
        },
      ],
      ...modelMeta,
    });
    const unknownSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    const unknownTurn = await capture.submitTurn(
      actor,
      unknownSession.sessionId,
      {
        modality: 'TEXT',
        text: 'Trồng cây lạ trong vườn 10 m2',
      },
    );
    expect(extractMock).toHaveBeenCalledTimes(2);
    expect(unknownTurn.state).toBe('CONFIRMING');
    const unknownUnitDraft = unknownTurn.drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    expect(unknownUnitDraft?.payload).toMatchObject({
      speciesLabel: 'Cây lạ',
      catalogStatus: 'UNVERIFIED',
    });
    expect(unknownUnitDraft?.payload.speciesId).toBeUndefined();
    const unknownCommit = await capture.confirm(
      actor,
      unknownSession.sessionId,
      {
        draftVersion: unknownTurn.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      },
    );
    const unknownUnitRef = unknownCommit.createdRefs.find(
      (ref) => ref.entityType === 'PRODUCTION_UNIT',
    );
    const unknownSiteRef = unknownCommit.createdRefs.find(
      (ref) => ref.entityType === 'SITE',
    );
    if (!unknownUnitRef || !unknownSiteRef) throw new Error('Missing refs');
    const unverifiedUnit = await prisma.productionUnit.findUniqueOrThrow({
      where: { id: unknownUnitRef.id },
    });
    expect(unverifiedUnit.catalogStatus).toBe('UNVERIFIED');
    const vuonSite = await prisma.site.findUniqueOrThrow({
      where: { id: unknownSiteRef.id },
    });
    expect(vuonSite.type).toBe('VUON');

    // Database default for a new unit never becomes VERIFIED.
    const defaultUnit = await prisma.productionUnit.create({
      data: {
        id: uuidv7(),
        siteId: vuonSite.id,
        speciesLabel: 'Cây mặc định',
        startDate: new Date(),
      },
    });
    expect(defaultUnit.catalogStatus).toBe('UNVERIFIED');

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'log_care_event',
          slots: { eventType: 'watering' },
          confidence: 0.86,
        },
      ],
      ...modelMeta,
    });
    const careSession = await capture.createSession(actor, { screen: 'voice' });
    const careTurn = await capture.submitTurn(actor, careSession.sessionId, {
      modality: 'TEXT',
      text: 'Tưới nước cho Cải ngọt',
    });
    expect(extractMock).toHaveBeenCalledTimes(3);
    expect(careTurn.state).toBe('CONFIRMING');
    const eventDraft = careTurn.drafts.find(
      (draft) => draft.entityType === 'EVENT_LOG',
    );
    expect(eventDraft?.payload).toMatchObject({
      eventType: 'watering',
      unitId: verifiedUnit.id,
    });
    const careCommit = await capture.confirm(actor, careSession.sessionId, {
      draftVersion: careTurn.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    const eventRef = careCommit.createdRefs.find(
      (ref) => ref.entityType === 'EVENT_LOG',
    );
    if (!eventRef) throw new Error('Missing event ref');
    const savedEvent = await prisma.eventLog.findUniqueOrThrow({
      where: { id: eventRef.id },
    });
    expect(savedEvent).toMatchObject({
      eventType: 'WATERING',
      unitId: verifiedUnit.id,
    });
  });

  it('creates LIVESTOCK and AQUA units through Capture with domain, species, stockCount and domain-appropriate start event', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const cases = [
      {
        speciesLabel: 'Gà',
        speciesId: 'LIVESTOCK_CHICKEN',
        domain: 'LIVESTOCK',
        stockCount: 12,
        siteType: 'CHUONG',
        text: 'Nuôi 12 con gà trong chuồng 20 m2',
      },
      {
        speciesLabel: 'Tôm sú',
        speciesId: 'AQUA_SHRIMP',
        domain: 'AQUA',
        stockCount: 300,
        siteType: 'AO',
        text: 'Nuôi 300 con tôm sú trong ao 500 m2',
      },
    ] as const;

    for (const item of cases) {
      extractMock.mockResolvedValueOnce({
        items: [
          {
            intent: 'create_crop_planting',
            slots: {
              speciesLabel: item.speciesLabel,
              stockCount: item.stockCount,
            },
            confidence: 0.9,
          },
        ],
        ...modelMeta,
      });
      const session = await capture.createSession(actor, { screen: 'voice' });
      const turn = await capture.submitTurn(actor, session.sessionId, {
        modality: 'TEXT',
        text: item.text,
      });
      expect(turn.state).toBe('CONFIRMING');
      expect(
        turn.drafts.find((draft) => draft.entityType === 'SITE')?.payload,
      ).toMatchObject({ siteType: item.siteType });
      expect(
        turn.drafts.find((draft) => draft.entityType === 'PRODUCTION_UNIT')
          ?.payload,
      ).toMatchObject({
        domain: item.domain,
        speciesId: item.speciesId,
        speciesLabel: item.speciesLabel,
        catalogStatus: 'VERIFIED',
        stockCount: item.stockCount,
      });
      expect(
        turn.drafts.find((draft) => draft.entityType === 'EVENT_LOG')?.payload,
      ).toMatchObject({
        domain: item.domain,
        eventType: 'observation',
      });

      const commit = await capture.confirm(actor, session.sessionId, {
        draftVersion: turn.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      });
      expect(commit.status).toBe('COMMITTED');
      const unitRef = commit.createdRefs.find(
        (ref) => ref.entityType === 'PRODUCTION_UNIT',
      );
      const siteRef = commit.createdRefs.find(
        (ref) => ref.entityType === 'SITE',
      );
      const eventRef = commit.createdRefs.find(
        (ref) => ref.entityType === 'EVENT_LOG',
      );
      if (!unitRef || !siteRef || !eventRef) {
        throw new Error('Missing created refs');
      }
      const [unit, site, event] = await Promise.all([
        prisma.productionUnit.findUniqueOrThrow({ where: { id: unitRef.id } }),
        prisma.site.findUniqueOrThrow({ where: { id: siteRef.id } }),
        prisma.eventLog.findUniqueOrThrow({ where: { id: eventRef.id } }),
      ]);
      expect(unit).toMatchObject({
        domain: item.domain,
        speciesId: item.speciesId,
        speciesLabel: item.speciesLabel,
        catalogStatus: 'VERIFIED',
        stockCount: item.stockCount,
      });
      expect(site.type).toBe(item.siteType);
      expect(event.eventType).toBe('OBSERVATION');
    }
  });

  it('rejects household profile location pairs outside the catalog on turn/correct-field/confirm and returns latest draft on 409', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const other = await createHousehold();
    const otherActor = {
      householdId: other.householdId,
      accountId: other.accountId,
    };

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'onboarding_conversation',
          slots: { provinceCode: '79', communeCode: '00004' },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    await expect(
      capture.submitTurn(actor, session.sessionId, {
        modality: 'TEXT',
        text: 'Khai báo sản xuất tại Hà Nội',
      }),
    ).rejects.toMatchObject({ code: 'LOCATION_NOT_FOUND' });
    expect(
      await prisma.entityDraft.count({
        where: { session: { householdId: h.householdId } },
      }),
    ).toBe(0);
    expect(
      await prisma.household.findUniqueOrThrow({
        where: { id: h.householdId },
      }),
    ).toMatchObject({ provinceCode: '01', communeCode: '00004' });

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'update_household_profile',
          slots: {
            displayName: 'Hộ nhà Lan',
            goals: ['market_sale'],
            sensitiveGroups: ['children'],
          },
          confidence: 0.91,
        },
      ],
      ...modelMeta,
    });
    const updateSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    const updateTurn = await capture.submitTurn(
      actor,
      updateSession.sessionId,
      {
        modality: 'TEXT',
        text: 'Cập nhật hồ sơ hộ: muốn bán ra thị trường, nhà có trẻ nhỏ',
      },
    );
    expect(updateTurn.state).toBe('CONFIRMING');
    const householdDraft = updateTurn.drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!householdDraft) throw new Error('Missing HOUSEHOLD_PROFILE draft');
    expect(
      (
        householdDraft.fieldProvenance as Array<{
          path: string;
          source: string;
        }>
      ).map((entry) => entry.path),
    ).toEqual(
      expect.arrayContaining(['displayName', 'goals', 'sensitiveGroups']),
    );
    for (const entry of householdDraft.fieldProvenance as Array<{
      source: string;
    }>) {
      expect(entry.source).toBe('user_text');
    }

    const provinceOnly = await capture.correctField(
      actor,
      updateSession.sessionId,
      {
        draftId: householdDraft.draftId,
        path: 'provinceCode',
        value: '79',
        source: 'user_text',
      },
    );
    expect(provinceOnly.state).toBe('CLARIFYING');
    const provinceDraft = provinceOnly.drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!provinceDraft) throw new Error('Missing province draft');
    await expect(
      capture.correctField(actor, updateSession.sessionId, {
        draftId: provinceDraft.draftId,
        path: 'communeCode',
        value: '00004',
        source: 'user_text',
      }),
    ).rejects.toMatchObject({ code: 'LOCATION_NOT_FOUND' });
    expect(
      await prisma.household.findUniqueOrThrow({
        where: { id: h.householdId },
      }),
    ).toMatchObject({
      displayName: 'Hộ test hồ sơ',
      provinceCode: '01',
      communeCode: '00004',
      goals: [],
      sensitiveGroups: [],
    });

    const corrected = await capture.correctField(
      actor,
      updateSession.sessionId,
      {
        draftId: provinceDraft.draftId,
        path: 'communeCode',
        value: '26743',
        source: 'user_text',
      },
    );
    expect(corrected.state).toBe('CONFIRMING');

    const latestDraft = corrected.drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(latestDraft?.payload).toMatchObject({
      provinceCode: '79',
      communeCode: '26743',
    });

    const stale = await capture
      .confirm(actor, updateSession.sessionId, {
        draftVersion: corrected.draftVersion - 1,
        idempotencyKey: `idem-${uuidv7()}`,
      })
      .catch((error: unknown) => error);
    expect(stale).toMatchObject({
      code: 'DRAFT_VERSION_CONFLICT',
      httpStatus: 409,
      details: { currentDraftVersion: corrected.draftVersion },
    });
    const staleDetails = stale as {
      details: {
        latestSession: {
          draftVersion: number;
          drafts: Array<{
            entityType: string;
            payload: Record<string, unknown>;
          }>;
        };
      };
    };
    expect(staleDetails.details.latestSession.draftVersion).toBe(
      corrected.draftVersion,
    );
    expect(
      staleDetails.details.latestSession.drafts.find(
        (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
      )?.payload,
    ).toMatchObject({
      displayName: 'Hộ nhà Lan',
      provinceCode: '79',
      communeCode: '26743',
      goals: ['market_sale'],
      sensitiveGroups: ['children'],
    });

    await expect(
      capture.confirm(otherActor, updateSession.sessionId, {
        draftVersion: corrected.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      }),
    ).rejects.toMatchObject({
      code: 'CAPTURE_SESSION_NOT_FOUND',
      httpStatus: 404,
    });

    const key = `idem-${uuidv7()}`;
    const commit = await capture.confirm(actor, updateSession.sessionId, {
      draftVersion: corrected.draftVersion,
      idempotencyKey: key,
    });
    expect(commit.status).toBe('COMMITTED');
    expect(
      commit.createdRefs.find((ref) => ref.entityType === 'HOUSEHOLD_PROFILE'),
    ).toMatchObject({ id: h.householdId });
    expect(
      await prisma.household.findUniqueOrThrow({
        where: { id: h.householdId },
      }),
    ).toMatchObject({
      displayName: 'Hộ nhà Lan',
      provinceCode: '79',
      communeCode: '26743',
      goals: ['market_sale'],
      sensitiveGroups: ['children'],
    });

    const replay = await capture.confirm(actor, updateSession.sessionId, {
      draftVersion: corrected.draftVersion,
      idempotencyKey: key,
    });
    expect(replay.commitId).toBe(commit.commitId);
    expect(
      await prisma.captureCommit.count({
        where: { sessionId: updateSession.sessionId },
      }),
    ).toBe(1);
    const outbox = await prisma.outboxEvent.findMany({
      where: { householdId: h.householdId, type: 'capture.committed' },
    });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.payload).toMatchObject({
      householdProfile: {
        changedFields: expect.arrayContaining([
          'displayName',
          'provinceCode',
          'communeCode',
          'goals',
          'sensitiveGroups',
        ]),
      },
    });
  });

  it('keeps per-unit onboarding species/domain/siteType and commits two independent sites, units and events in both unit orders', async () => {
    const localAi = new LocalAiProvider(new ConfigService({}));
    const orders = [
      'Khai báo sản xuất: tôi trồng cải ngọt 20m2 và nuôi 50 con gà ở Hà Nội, Ba Đình',
      'Khai báo sản xuất: tôi nuôi 50 con gà và trồng cải ngọt 20m2 ở Hà Nội, Ba Đình',
    ];
    for (const text of orders) {
      const h = await createHousehold();
      const actor = { householdId: h.householdId, accountId: h.accountId };
      extractMock.mockImplementation((value: string) => localAi.extract(value));
      const session = await capture.createSession(actor, {
        screen: 'voice',
      });
      const turn = await capture.submitTurn(actor, session.sessionId, {
        modality: 'TEXT',
        text,
      });
      expect(turn.state, text).toBe('CONFIRMING');
      const siteDrafts = turn.drafts.filter(
        (draft) => draft.entityType === 'SITE',
      );
      const unitDrafts = turn.drafts.filter(
        (draft) => draft.entityType === 'PRODUCTION_UNIT',
      );
      const eventDrafts = turn.drafts.filter(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      expect(siteDrafts, text).toHaveLength(2);
      expect(unitDrafts, text).toHaveLength(2);
      expect(eventDrafts, text).toHaveLength(2);
      expect(
        new Set(siteDrafts.map((draft) => draft.payload.localRef)).size,
        text,
      ).toBe(2);
      expect(
        new Set(unitDrafts.map((draft) => draft.payload.localRef)).size,
        text,
      ).toBe(2);

      const cropUnit = unitDrafts.find(
        (draft) => draft.payload.speciesLabel === 'Cải ngọt',
      );
      const chickenUnit = unitDrafts.find(
        (draft) => draft.payload.speciesLabel === 'Gà',
      );
      expect(cropUnit?.payload, text).toMatchObject({
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'VERIFIED',
        domain: 'CROP',
      });
      expect(chickenUnit?.payload, text).toMatchObject({
        speciesId: 'LIVESTOCK_CHICKEN',
        speciesLabel: 'Gà',
        catalogStatus: 'VERIFIED',
        domain: 'LIVESTOCK',
        stockCount: 50,
      });
      const siteByRef = new Map(
        siteDrafts.map((draft) => [draft.payload.localRef, draft.payload]),
      );
      expect(siteByRef.get(cropUnit?.payload.siteRef), text).toMatchObject({
        siteType: 'LUONG',
        name: 'Luống Cải ngọt',
        areaM2: 20,
      });
      expect(siteByRef.get(chickenUnit?.payload.siteRef), text).toMatchObject({
        siteType: 'CHUONG',
        name: 'Chuồng Gà',
      });
      expect(
        new Set(eventDrafts.map((draft) => draft.payload.unitRef)).size,
        text,
      ).toBe(2);
      expect(
        new Set(eventDrafts.map((draft) => draft.payload.siteRef)).size,
        text,
      ).toBe(2);

      const commit = await capture.confirm(actor, session.sessionId, {
        draftVersion: turn.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      });
      expect(commit.status, text).toBe('COMMITTED');
      const [units, sites, events] = await Promise.all([
        prisma.productionUnit.findMany({
          where: { site: { farm: { householdId: h.householdId } } },
          include: { site: true },
        }),
        prisma.site.findMany({
          where: { farm: { householdId: h.householdId } },
          include: { units: true },
        }),
        prisma.eventLog.findMany({
          where: { householdId: h.householdId },
        }),
      ]);
      expect(units, text).toHaveLength(2);
      expect(sites, text).toHaveLength(2);
      expect(events, text).toHaveLength(2);
      expect(
        sites.map((site) => site.units.length),
        text,
      ).toEqual([1, 1]);
      expect(
        events.every((event) => event.unitId && event.siteId),
        text,
      ).toBe(true);
      const savedCrop = units.find((unit) => unit.speciesLabel === 'Cải ngọt');
      const savedChicken = units.find((unit) => unit.speciesLabel === 'Gà');
      if (!savedCrop || !savedChicken) {
        throw new Error(`Missing saved units for ${text}`);
      }
      expect(savedCrop, text).toMatchObject({
        speciesId: 'CROP_CABBAGE_SWEET',
        domain: 'CROP',
        catalogStatus: 'VERIFIED',
        site: { name: 'Luống Cải ngọt', type: 'LUONG', areaM2: 20 },
      });
      expect(savedChicken, text).toMatchObject({
        speciesId: 'LIVESTOCK_CHICKEN',
        domain: 'LIVESTOCK',
        catalogStatus: 'VERIFIED',
        stockCount: 50,
        site: { name: 'Chuồng Gà', type: 'CHUONG' },
      });
      expect(savedCrop.siteId, text).not.toBe(savedChicken.siteId);
      const eventsByUnit = new Map(
        events.map((event) => [event.unitId, event]),
      );
      expect(eventsByUnit.get(savedCrop.id)?.siteId, text).toBe(
        savedCrop.siteId,
      );
      expect(eventsByUnit.get(savedChicken.id)?.siteId, text).toBe(
        savedChicken.siteId,
      );
    }
  });

  it('keeps item rawLabel UNVERIFIED instead of resolving a different species from ctx.text', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'create_crop_planting',
          slots: { speciesLabel: 'Cây lạ', areaM2: 5 },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Hôm nay tôi trồng cải ngọt 5m2 nhưng thực ra là cây lạ',
    });
    const unitDraft = turn.drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    expect(unitDraft?.payload).toMatchObject({
      speciesLabel: 'Cây lạ',
      catalogStatus: 'UNVERIFIED',
    });
    expect(unitDraft?.payload.speciesId).toBeUndefined();
    expect(
      turn.drafts.find((draft) => draft.entityType === 'SITE')?.payload.name,
    ).toBe('Luống Cây lạ');
  });

  it('commits HOUSEHOLD_PROFILE onboarding + farm bundle atomically and idempotently', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };

    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'onboarding_conversation',
          slots: {
            displayName: 'Hộ nhà Lan',
            goals: ['market_sale'],
            sensitiveGroups: ['children'],
          },
          confidence: 0.93,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình, diện tích 20 m2',
    });
    expect(turn.state).toBe('CONFIRMING');
    expect(turn.drafts.map((draft) => draft.entityType)).toEqual(
      expect.arrayContaining([
        'HOUSEHOLD_PROFILE',
        'SITE',
        'PRODUCTION_UNIT',
        'EVENT_LOG',
      ]),
    );
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);
    expect(
      await prisma.productionUnit.count({
        where: { site: { farm: { householdId: h.householdId } } },
      }),
    ).toBe(0);
    expect(
      await prisma.eventLog.count({ where: { householdId: h.householdId } }),
    ).toBe(0);

    const key = `idem-${uuidv7()}`;
    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: turn.draftVersion,
      idempotencyKey: key,
    });
    expect(commit.status).toBe('COMMITTED');
    expect(commit.createdRefs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityType: 'HOUSEHOLD_PROFILE',
          id: h.householdId,
        }),
        expect.objectContaining({ entityType: 'SITE' }),
        expect.objectContaining({ entityType: 'PRODUCTION_UNIT' }),
        expect.objectContaining({ entityType: 'EVENT_LOG' }),
      ]),
    );
    expect(
      await prisma.household.findUniqueOrThrow({
        where: { id: h.householdId },
      }),
    ).toMatchObject({
      displayName: 'Hộ nhà Lan',
      provinceCode: '01',
      communeCode: '00004',
      goals: ['market_sale'],
      sensitiveGroups: ['children'],
    });
    const counts = {
      farms: await prisma.farm.count({
        where: { householdId: h.householdId },
      }),
      sites: await prisma.site.count({
        where: { farm: { householdId: h.householdId } },
      }),
      units: await prisma.productionUnit.count({
        where: { site: { farm: { householdId: h.householdId } } },
      }),
      events: await prisma.eventLog.count({
        where: { householdId: h.householdId },
      }),
    };
    expect(counts).toEqual({ farms: 1, sites: 1, units: 1, events: 1 });

    const replay = await capture.confirm(actor, session.sessionId, {
      draftVersion: turn.draftVersion,
      idempotencyKey: key,
    });
    expect(replay.commitId).toBe(commit.commitId);
    expect({
      farms: await prisma.farm.count({
        where: { householdId: h.householdId },
      }),
      sites: await prisma.site.count({
        where: { farm: { householdId: h.householdId } },
      }),
      units: await prisma.productionUnit.count({
        where: { site: { farm: { householdId: h.householdId } } },
      }),
      events: await prisma.eventLog.count({
        where: { householdId: h.householdId },
      }),
    }).toEqual(counts);
    expect(
      await prisma.captureCommit.count({
        where: { sessionId: session.sessionId },
      }),
    ).toBe(1);
  });

  it('handles update field selection, equal-value clearing, missingRequired consistency, commune-first location and partial location defer on Postgres', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    await prisma.household.update({
      where: { id: h.householdId },
      data: {
        displayName: 'Hộ cũ',
        goals: ['market_sale'],
        sensitiveGroups: ['children'],
      },
    });

    const selectedSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    extractMock.mockResolvedValueOnce({
      items: [
        { intent: 'update_household_profile', slots: {}, confidence: 0.9 },
      ],
      ...modelMeta,
    });
    const selectionQuestion = await capture.submitTurn(
      actor,
      selectedSession.sessionId,
      { modality: 'TEXT', text: 'Tôi muốn sửa thông tin cá nhân' },
    );
    expect(selectionQuestion.state).toBe('CLARIFYING');
    expect(selectionQuestion.assistantQuestion).toMatch(
      /muốn sửa thông tin nào/i,
    );
    const selectedField = await capture.submitTurn(
      actor,
      selectedSession.sessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'householdProfileUpdate',
          value: 'displayName',
          label: 'Họ tên',
        },
      },
    );
    expect(selectedField.state).toBe('CLARIFYING');
    expect(selectedField.assistantQuestion).toMatch(/tên hiển thị/i);
    expect(selectedField.draftVersion).toBe(selectionQuestion.draftVersion + 1);
    extractMock.mockResolvedValueOnce({
      items: [],
      confidence: 0.5,
      ...modelMeta,
    });
    const named = await capture.submitTurn(actor, selectedSession.sessionId, {
      modality: 'TEXT',
      text: 'Hộ nhà Mận',
    });
    expect(named.state).toBe('CONFIRMING');
    expect(
      named.drafts.find((d) => d.entityType === 'HOUSEHOLD_PROFILE')?.payload,
    ).toMatchObject({ displayName: 'Hộ nhà Mận' });
    const renamedCommit = await capture.confirm(
      actor,
      selectedSession.sessionId,
      {
        draftVersion: named.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      },
    );
    expect(renamedCommit.status).toBe('COMMITTED');
    expect(
      await prisma.household.findUniqueOrThrow({
        where: { id: h.householdId },
      }),
    ).toMatchObject({ displayName: 'Hộ nhà Mận' });

    const revertSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'update_household_profile',
          slots: { goals: ['family_food'] },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const changedGoals = await capture.submitTurn(
      actor,
      revertSession.sessionId,
      { modality: 'TEXT', text: 'Mục tiêu của tôi là tự cung tự cấp' },
    );
    expect(changedGoals.state).toBe('CONFIRMING');
    expect(
      changedGoals.drafts.find((d) => d.entityType === 'HOUSEHOLD_PROFILE')
        ?.payload,
    ).toMatchObject({ goals: ['family_food'] });
    extractMock.mockResolvedValueOnce({
      items: [],
      confidence: 0.5,
      ...modelMeta,
    });
    const reverted = await capture.submitTurn(actor, revertSession.sessionId, {
      modality: 'TEXT',
      text: 'À không, bán ra thị trường thôi',
    });
    expect(reverted.state).toBe('CLARIFYING');
    const revertedDraft = reverted.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(revertedDraft?.payload.goals).toBeUndefined();
    expect(revertedDraft?.missingRequired).toContain('householdProfileUpdate');
    await expect(
      capture.confirm(actor, revertSession.sessionId, {
        draftVersion: reverted.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CAPTURE_STATE' });
    expect(
      await prisma.household.findUniqueOrThrow({
        where: { id: h.householdId },
      }),
    ).toMatchObject({ goals: ['market_sale'] });

    const equalSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    extractMock.mockResolvedValueOnce({
      items: [
        { intent: 'update_household_profile', slots: {}, confidence: 0.9 },
      ],
      ...modelMeta,
    });
    const asked = await capture.submitTurn(actor, equalSession.sessionId, {
      modality: 'TEXT',
      text: 'Tôi muốn sửa thông tin cá nhân',
    });
    const askedDraft = asked.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!askedDraft) throw new Error('Missing household draft');
    const equalResponse = await capture.correctField(
      actor,
      equalSession.sessionId,
      {
        draftId: askedDraft.draftId,
        path: 'displayName',
        value: 'Hộ nhà Mận',
        source: 'user_text',
      },
    );
    expect(equalResponse.state).toBe('CLARIFYING');
    const equalDraft = equalResponse.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(equalDraft?.missingRequired).toContain('householdProfileUpdate');
    expect(equalDraft?.fieldProvenance).toEqual([]);

    await prisma.household.update({
      where: { id: h.householdId },
      data: { provinceCode: '79', communeCode: '26743' },
    });
    const locationSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    extractMock.mockResolvedValueOnce({
      items: [
        { intent: 'update_household_profile', slots: {}, confidence: 0.9 },
      ],
      ...modelMeta,
    });
    const locationAsk = await capture.submitTurn(
      actor,
      locationSession.sessionId,
      { modality: 'TEXT', text: 'Tôi muốn sửa thông tin cá nhân' },
    );
    let locationDraft = locationAsk.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!locationDraft) throw new Error('Missing household draft');
    const communeFirst = await capture.correctField(
      actor,
      locationSession.sessionId,
      {
        draftId: locationDraft.draftId,
        path: 'communeCode',
        value: '00008',
        source: 'user_text',
      },
    );
    expect(communeFirst.state).toBe('CLARIFYING');
    locationDraft = communeFirst.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!locationDraft) throw new Error('Missing household draft');
    const provinceThen = await capture.correctField(
      actor,
      locationSession.sessionId,
      {
        draftId: locationDraft.draftId,
        path: 'provinceCode',
        value: '01',
        source: 'user_text',
      },
    );
    expect(provinceThen.state).toBe('CONFIRMING');
    const locatedDraft = provinceThen.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(locatedDraft?.payload).toMatchObject({
      provinceCode: '01',
      communeCode: '00008',
    });
    expect(locatedDraft?.missingRequired).toEqual([]);
    const locationCommit = await capture.confirm(
      actor,
      locationSession.sessionId,
      {
        draftVersion: provinceThen.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      },
    );
    expect(locationCommit.status).toBe('COMMITTED');
    expect(
      await prisma.household.findUniqueOrThrow({
        where: { id: h.householdId },
      }),
    ).toMatchObject({ provinceCode: '01', communeCode: '00008' });

    const partialSession = await capture.createSession(actor, {
      screen: 'voice',
    });
    extractMock.mockResolvedValueOnce({
      items: [
        { intent: 'update_household_profile', slots: {}, confidence: 0.9 },
      ],
      ...modelMeta,
    });
    const partialAsk = await capture.submitTurn(
      actor,
      partialSession.sessionId,
      {
        modality: 'TEXT',
        text: 'Tôi muốn sửa thông tin cá nhân',
      },
    );
    let partialDraft = partialAsk.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!partialDraft) throw new Error('Missing household draft');
    const partial = await capture.correctField(
      actor,
      partialSession.sessionId,
      {
        draftId: partialDraft.draftId,
        path: 'provinceCode',
        value: '79',
        source: 'user_text',
      },
    );
    expect(partial.assistantQuestion).toMatch(/tỉnh\/thành/i);
    expect(partial.options.length).toBeGreaterThan(0);
    expect(partial.options.length).toBeLessThanOrEqual(4);
    for (const option of partial.options) {
      expect(option.value).toMatch(/^79\|/);
    }
    const deferred = await capture.submitTurn(actor, partialSession.sessionId, {
      modality: 'TEXT',
      text: 'Để sau',
    });
    expect(deferred.state).toBe('CLARIFYING');
    expect(deferred.assistantQuestion).toMatch(/để lại sau/i);
    partialDraft = deferred.drafts.find(
      (d) => d.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(partialDraft?.missingRequired).toContain('householdLocation');
    expect(
      (
        (partialDraft?.fieldProvenance ?? []) as Array<{
          path: string;
          status: string;
        }>
      ).some(
        (entry) =>
          entry.path === 'householdLocation' && entry.status === 'deferred',
      ),
    ).toBe(true);
  });

  it('updates speciesId on the second unit without renaming the first unit site on Postgres', async () => {
    const localAi = new LocalAiProvider(new ConfigService({}));
    extractMock.mockImplementation((value: string) => localAi.extract(value));
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    const session = await capture.createSession(actor, { screen: 'voice' });
    const turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo sản xuất: tôi trồng cải ngọt 20m2 và nuôi 50 con gà ở Hà Nội, Ba Đình',
    });
    expect(turn.state).toBe('CONFIRMING');
    const units = turn.drafts.filter(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    const sites = turn.drafts.filter((draft) => draft.entityType === 'SITE');
    expect(units).toHaveLength(2);
    expect(sites).toHaveLength(2);
    const cropUnit = units.find(
      (draft) => draft.payload.speciesLabel === 'Cải ngọt',
    );
    const chickenUnit = units.find(
      (draft) => draft.payload.speciesLabel === 'Gà',
    );
    if (!cropUnit || !chickenUnit) throw new Error('Missing units');
    const cropRef = cropUnit.payload.siteRef;
    const chickenRef = chickenUnit.payload.siteRef;
    const corrected = await capture.correctField(actor, session.sessionId, {
      draftId: chickenUnit.draftId,
      path: 'speciesId',
      value: 'LIVESTOCK_DUCK',
      source: 'user_text',
    });
    const correctedSites = corrected.drafts.filter(
      (draft) => draft.entityType === 'SITE',
    );
    const correctedUnits = corrected.drafts.filter(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    expect(
      correctedSites.find((draft) => draft.payload.localRef === cropRef)
        ?.payload,
    ).toMatchObject({ name: 'Luống Cải ngọt' });
    expect(
      correctedSites.find((draft) => draft.payload.localRef === chickenRef)
        ?.payload,
    ).toMatchObject({ name: 'Chuồng Vịt' });
    expect(
      correctedUnits.find((draft) => draft.payload.siteRef === cropRef)
        ?.payload,
    ).toMatchObject({
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
    });
    expect(
      correctedUnits.find((draft) => draft.payload.siteRef === chickenRef)
        ?.payload,
    ).toMatchObject({
      speciesId: 'LIVESTOCK_DUCK',
      speciesLabel: 'Vịt',
    });
    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: corrected.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    expect(commit.status).toBe('COMMITTED');
    const savedSites = await prisma.site.findMany({
      where: { farm: { householdId: h.householdId } },
      include: { units: true },
    });
    expect(savedSites).toHaveLength(2);
    expect(
      savedSites.find((site) => site.units[0]?.speciesLabel === 'Vịt')?.name,
    ).toBe('Chuồng Vịt');
    expect(
      savedSites.find((site) => site.units[0]?.speciesLabel === 'Cải ngọt')
        ?.name,
    ).toBe('Luống Cải ngọt');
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
});
