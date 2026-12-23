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

describeDb('Capture household onboarding integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let capture: CaptureService;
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
        loginIdentifier: `capture-onboarding-${accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: 'Hộ test onboarding',
        provinceCode: '01',
        communeCode: '00004',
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
    const catalog = new ReferenceCatalogService(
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
      new ReferenceCatalogService(knowledgeRepo),
      households,
      records,
      {} as never,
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

  it('persists optional Để sau as deferred provenance and commits the certain onboarding part on Postgres', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'onboarding_conversation',
          slots: { speciesLabel: 'Cải ngọt' },
          confidence: 0.93,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const first = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo sản xuất: tôi trồng cải ngọt',
    });
    expect(first.state).toBe('CLARIFYING');
    expect(first.assistantQuestion).toMatch(/bao nhiêu mét vuông/i);
    const scaleDeferred = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Để sau',
    });
    expect(scaleDeferred.assistantQuestion).toMatch(/mục tiêu/i);
    const goalsDeferred = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Để sau',
    });
    expect(goalsDeferred.assistantQuestion).toMatch(/cần chú ý/i);
    const groupsDeferred = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Để sau',
    });
    expect(groupsDeferred.state).toBe('CONFIRMING');
    expect(groupsDeferred.assistantQuestion).toContain('?');
    const householdDraft = groupsDeferred.drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(householdDraft?.fieldProvenance).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'goals',
          source: 'user_skip',
          status: 'deferred',
        }),
        expect.objectContaining({
          path: 'sensitiveGroups',
          source: 'user_skip',
          status: 'deferred',
        }),
      ]),
    );
    expect(
      groupsDeferred.drafts.find((draft) => draft.entityType === 'SITE')
        ?.fieldProvenance,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'areaM2',
          source: 'user_skip',
          status: 'deferred',
        }),
      ]),
    );

    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: groupsDeferred.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    expect(commit.status).toBe('COMMITTED');
    expect(commit.createdRefs.map((ref) => ref.entityType)).toEqual(
      expect.arrayContaining([
        'HOUSEHOLD_PROFILE',
        'SITE',
        'PRODUCTION_UNIT',
        'EVENT_LOG',
      ]),
    );
    const household = await prisma.household.findUniqueOrThrow({
      where: { id: h.householdId },
    });
    expect(household.goals).toEqual([]);
    expect(household.sensitiveGroups).toEqual([]);
    const savedSite = await prisma.site.findFirst({
      where: { farm: { householdId: h.householdId } },
    });
    expect(savedSite?.areaM2 ?? null).toBeNull();
    const savedDrafts = await prisma.entityDraft.findMany({
      where: { sessionId: session.sessionId },
    });
    expect(savedDrafts.every((draft) => draft.status === 'COMMITTED')).toBe(
      true,
    );
    const storedHousehold = savedDrafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!storedHousehold) throw new Error('Missing stored household draft');
    const storedProvenance = storedHousehold.fieldProvenance as Array<{
      path: string;
      status: string;
    }>;
    expect(
      storedProvenance.some(
        (entry) => entry.path === 'goals' && entry.status === 'deferred',
      ),
    ).toBe(true);
    expect(
      await prisma.captureCommit.count({
        where: { sessionId: session.sessionId },
      }),
    ).toBe(1);
  });

  it('commits an UNVERIFIED onboarding species without creating care plans or tasks on Postgres', async () => {
    const h = await createHousehold();
    const actor = { householdId: h.householdId, accountId: h.accountId };
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'onboarding_conversation',
          slots: { speciesLabel: 'Cây lạ', areaM2: 5 },
          confidence: 0.9,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo sản xuất: tôi trồng cây lạ ở Hà Nội, Ba Đình, diện tích 5 m2',
    });
    expect(turn.state).toBe('CONFIRMING');
    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: turn.draftVersion,
      idempotencyKey: `idem-${uuidv7()}`,
    });
    expect(commit.status).toBe('COMMITTED');
    const unit = await prisma.productionUnit.findFirst({
      where: { site: { farm: { householdId: h.householdId } } },
    });
    expect(unit).toMatchObject({
      speciesLabel: 'Cây lạ',
      catalogStatus: 'UNVERIFIED',
    });
    expect(unit?.speciesId ?? null).toBeNull();
    expect(
      await prisma.carePlan.count({ where: { householdId: h.householdId } }),
    ).toBe(0);
    expect(
      await prisma.careTask.count({
        where: { unitId: unit?.id ?? '' },
      }),
    ).toBe(0);
  });

  it('keeps missing onboarding location as draft and creates no farm until location is supplied', async () => {
    const h = await createHousehold();
    await prisma.household.update({
      where: { id: h.householdId },
      data: { provinceCode: '', communeCode: '' },
    });
    const actor = { householdId: h.householdId, accountId: h.accountId };
    extractMock.mockResolvedValueOnce({
      items: [
        {
          intent: 'onboarding_conversation',
          slots: { speciesLabel: 'Cải ngọt', areaM2: 20 },
          confidence: 0.93,
        },
      ],
      ...modelMeta,
    });
    const session = await capture.createSession(actor, { screen: 'voice' });
    const turn = await capture.submitTurn(actor, session.sessionId, {
      modality: 'TEXT',
      text: 'Khai báo sản xuất: tôi trồng cải ngọt 20 m2',
    });
    expect(turn.state).toBe('CLARIFYING');
    expect(turn.assistantQuestion).toMatch(/tỉnh\/thành/i);
    const householdDraft = turn.drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(householdDraft?.payload).not.toHaveProperty('provinceCode');
    expect(householdDraft?.payload).not.toHaveProperty('communeCode');
    expect(householdDraft?.missingRequired).toContain('householdLocation');
    expect(
      await prisma.farm.count({ where: { householdId: h.householdId } }),
    ).toBe(0);
    expect(
      await prisma.productionUnit.count({
        where: { site: { farm: { householdId: h.householdId } } },
      }),
    ).toBe(0);
    await expect(
      capture.confirm(actor, session.sessionId, {
        draftVersion: turn.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CAPTURE_STATE' });
  });
});
