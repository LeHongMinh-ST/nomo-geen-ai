import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
} from 'vitest';
import type { VisionAnalyzerPort } from '../../../platform/ai-gateway/domain/ai.ports.js';
import { MediaService } from '../../../platform/media-assets/application/media.service.js';
import { MEDIA_REPOSITORY } from '../../../platform/media-assets/domain/media.repository.js';
import { LocalMediaStorage } from '../../../platform/media-assets/infrastructure/local-media.storage.js';
import { PrismaMediaRepository } from '../../../platform/media-assets/infrastructure/prisma-media.repository.js';
import { CLOCK } from '../../../shared/clock/clock.js';
import { configureApp } from '../../../shared/config/configure-app.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { OutboxHandlers } from '../../../shared/outbox/outbox-handlers.js';
import { integrationDatabaseUrl } from '../../../shared/testing/integration-db.js';
import { FarmRecordsController } from '../../farm-records/api/farm-records.controller.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../../farm-records/infrastructure/prisma-farm-records.repository.js';
import { PestDiseaseService } from '../../knowledge/application/pest-disease.service.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import { PrismaKnowledgeRepository } from '../../knowledge/infrastructure/prisma-knowledge.repository.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import { PrismaSafetyRepository } from '../../safety-decision/infrastructure/prisma-safety.repository.js';
import { DiagnosisController } from '../api/diagnosis.controller.js';
import { CropRouterService } from '../application/crop-router.service.js';
import { DiagnosisService } from '../application/diagnosis.service.js';
import { DiagnosisAnalysisHandler } from '../application/diagnosis-analysis.handler.js';
import { DIAGNOSIS_REPOSITORY } from '../domain/diagnosis.repository.js';
import { DIAGNOSIS_HEALTH_READ_PORT } from '../domain/diagnosis-health.port.js';
import { IMAGE_QUALITY_PORT } from '../domain/image-quality.port.js';
import { BasicImageQualityProvider } from '../infrastructure/basic-image-quality.provider.js';
import { ConfidencePolicyConfigService } from '../infrastructure/confidence-policy.config.js';
import { PrismaDiagnosisRepository } from '../infrastructure/prisma-diagnosis.repository.js';
import { PrismaDiagnosisHealthReader } from '../infrastructure/prisma-diagnosis-health.reader.js';
import { PrismaDiagnosisSafetyAdapter } from '../infrastructure/prisma-diagnosis-safety.adapter.js';

const TEST_DATABASE_URL = integrationDatabaseUrl();
const describeDb = TEST_DATABASE_URL ? describe : describe.skip;
const FIXED_NOW = new Date('2026-12-20T00:00:00.000Z'); // 07:00 VN

describeDb('Diagnosis + health profile integration', () => {
  let raw: PrismaClient;
  let prisma: PrismaService;
  let app: NestFastifyApplication;
  let mediaDir: string;
  let accountA: string;
  let accountB: string;
  let householdA: string;
  let householdB: string;
  let siteA: string;
  let siteA2: string;
  let siteB: string;
  let unitA: string;
  let unitB: string;
  let conversationA: string;
  let conversationB: string;
  let mediaA: string;
  let mediaB: string;
  let mediaSmallA: string;
  const accountIds: string[] = [];
  const householdIds: string[] = [];
  const knowledgeItemIds: string[] = [];

  function headers(householdId: string, accountId: string) {
    return {
      'x-test-household': householdId,
      'x-test-account': accountId,
    };
  }

  async function createHousehold(label: string) {
    const accountId = uuidv7();
    const householdId = uuidv7();
    accountIds.push(accountId);
    householdIds.push(householdId);
    await prisma.account.create({
      data: {
        id: accountId,
        loginIdentifier: `diag-profile-${label}-${accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: householdId,
        ownerAccountId: accountId,
        displayName: `Hộ ${label}`,
        provinceCode: '01',
        communeCode: '00004',
        status: 'ARCHIVED',
      },
    });
    return { accountId, householdId };
  }

  async function createFarmRecords(householdId: string, label: string) {
    const farmId = uuidv7();
    const primarySiteId = uuidv7();
    const secondarySiteId = uuidv7();
    const unitId = uuidv7();
    await prisma.farm.create({
      data: {
        id: farmId,
        householdId,
        displayName: `Vườn ${label}`,
        provinceCode: '01',
        communeCode: '00004',
        type: 'GARDEN',
        status: 'ACTIVE',
        isDefault: true,
        profileVersion: 1,
      },
    });
    await prisma.site.create({
      data: {
        id: primarySiteId,
        farmId,
        type: 'LUONG',
        name: `Luống ${label}`,
        status: 'ACTIVE',
      },
    });
    await prisma.site.create({
      data: {
        id: secondarySiteId,
        farmId,
        type: 'VUON',
        name: `Vườn phụ ${label}`,
        status: 'ACTIVE',
      },
    });
    await prisma.productionUnit.create({
      data: {
        id: unitId,
        siteId: primarySiteId,
        domain: 'CROP',
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'UNVERIFIED',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        status: 'ACTIVE',
      },
    });
    return { farmId, primarySiteId, secondarySiteId, unitId };
  }

  async function createConversation(householdId: string) {
    const id = uuidv7();
    await prisma.conversation.create({ data: { id, householdId } });
    return id;
  }

  async function createMedia(
    householdId: string,
    mime: string,
    sizeBytes: number,
  ) {
    const id = uuidv7();
    await prisma.mediaAsset.create({
      data: {
        id,
        ownerHouseholdId: householdId,
        purpose: 'DIAGNOSIS_PHOTO',
        mime,
        sizeBytes,
        checksum: uuidv7().replaceAll('-', '').padEnd(64, '0'),
        storageKey: `${householdId}/${id}.jpg`,
        status: 'READY',
        ttlAt: new Date(FIXED_NOW.getTime() + 24 * 60 * 60 * 1000),
      },
    });
    return id;
  }

  function postCase(
    householdId: string,
    accountId: string,
    payload: Record<string, unknown>,
  ) {
    return app.inject({
      method: 'POST',
      url: '/api/v1/diagnosis/cases',
      headers: headers(householdId, accountId),
      payload,
    });
  }

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'nomo-diag-it-'));
    raw = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await raw.$connect();
    prisma = raw as unknown as PrismaService;
    const config = new ConfigService({
      MEDIA_DIR: mediaDir,
      MEDIA_SIGNING_SECRET: 'test-media-secret-16chars',
      MEDIA_MAX_IMAGE_BYTES: 5_242_880,
      MEDIA_MAX_AUDIO_BYTES: 10_485_760,
      MEDIA_DIAGNOSIS_TTL_DAYS: 30,
      MEDIA_AUDIO_TTL_HOURS: 24,
      MEDIA_NEWS_TTL_DAYS: 365,
      MEDIA_CLEANUP_ENABLED: false,
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [DiagnosisController, FarmRecordsController],
      providers: [
        DiagnosisService,
        CropRouterService,
        {
          provide: DIAGNOSIS_REPOSITORY,
          useClass: PrismaDiagnosisRepository,
        },
        {
          provide: IMAGE_QUALITY_PORT,
          useClass: BasicImageQualityProvider,
        },
        {
          provide: DIAGNOSIS_HEALTH_READ_PORT,
          useClass: PrismaDiagnosisHealthReader,
        },
        {
          provide: MEDIA_REPOSITORY,
          useClass: PrismaMediaRepository,
        },
        MediaService,
        LocalMediaStorage,
        { provide: ConfigService, useValue: config },
        { provide: CLOCK, useValue: { now: () => FIXED_NOW } },
        OutboxService,
        PrismaFarmRecordsRepository,
        FarmRecordsService,
        { provide: PrismaService, useValue: prisma },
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
    await rm(mediaDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    accountIds.length = 0;
    householdIds.length = 0;
    knowledgeItemIds.length = 0;
    const a = await createHousehold('A');
    const b = await createHousehold('B');
    accountA = a.accountId;
    householdA = a.householdId;
    accountB = b.accountId;
    householdB = b.householdId;
    const recordsA = await createFarmRecords(householdA, 'A');
    siteA = recordsA.primarySiteId;
    siteA2 = recordsA.secondarySiteId;
    unitA = recordsA.unitId;
    const recordsB = await createFarmRecords(householdB, 'B');
    siteB = recordsB.primarySiteId;
    unitB = recordsB.unitId;
    conversationA = await createConversation(householdA);
    conversationB = await createConversation(householdB);
    mediaA = await createMedia(householdA, 'image/jpeg', 20_000);
    mediaB = await createMedia(householdB, 'image/jpeg', 20_000);
    mediaSmallA = await createMedia(householdA, 'image/jpeg', 1_000);
  });

  afterEach(async () => {
    if (householdIds.length === 0) return;
    await prisma.diagnosisCase.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.outboxEvent.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.conversation.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.safetyWindow.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.safetyCheck.deleteMany({
      where: { householdId: { in: householdIds } },
    });
    await prisma.mediaAsset.deleteMany({
      where: { ownerHouseholdId: { in: householdIds } },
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
    if (knowledgeItemIds.length > 0) {
      await prisma.pestDiseaseProfile.deleteMany({
        where: { knowledgeItemId: { in: knowledgeItemIds } },
      });
      await prisma.knowledgeItem.deleteMany({
        where: { id: { in: knowledgeItemIds } },
      });
    }
    await prisma.pestDiseaseProfile.deleteMany({
      where: { authorId: { in: accountIds } },
    });
  });

  it('creates a linked case with derived site/species, origin conversation and idempotent retry', async () => {
    const payload = {
      mediaIds: [mediaA],
      unitId: unitA,
      originConversationId: conversationA,
      idempotencyKey: 'idem-case-1',
    };
    const created = await postCase(householdA, accountA, payload);
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body).toMatchObject({
      status: 'ANALYZING',
      subjectDomain: 'CROP',
      unitId: unitA,
      siteId: siteA,
      speciesId: 'CROP_CABBAGE_SWEET',
      originConversationId: conversationA,
      selectedCandidateId: null,
      mediaIds: [mediaA],
    });
    const cases = await prisma.diagnosisCase.findMany({
      where: { householdId: householdA },
    });
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({
      id: body.caseId,
      unitId: unitA,
      siteId: siteA,
      originConversationId: conversationA,
      idempotencyKey: 'idem-case-1',
      subjectRef: { speciesId: 'CROP_CABBAGE_SWEET' },
    });
    const outbox = await prisma.outboxEvent.findMany({
      where: { aggregateId: body.caseId },
    });
    expect(
      outbox.some((event) => event.type === 'diagnosis.analysis.requested'),
    ).toBe(true);

    const retry = await postCase(householdA, accountA, {
      ...payload,
      idempotencyKey: undefined,
      clientRequestId: 'idem-case-1',
    });
    expect(retry.statusCode).toBe(201);
    expect(retry.json().caseId).toBe(body.caseId);
    expect(
      await prisma.diagnosisCase.count({ where: { householdId: householdA } }),
    ).toBe(1);

    const conflict = await postCase(householdA, accountA, {
      ...payload,
      speciesId: 'CROP_TOMATO',
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });

    const keyConflict = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      idempotencyKey: 'key-a',
      clientRequestId: 'key-b',
    });
    expect(keyConflict.statusCode).toBe(400);
    expect(keyConflict.json()).toMatchObject({
      code: 'IDEMPOTENCY_KEY_CONFLICT',
    });

    const explicit = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: unitA,
      siteId: siteA,
      speciesId: 'CROP_TOMATO',
      idempotencyKey: 'explicit-1',
    });
    expect(explicit.statusCode).toBe(201);
    expect(explicit.json()).toMatchObject({
      unitId: unitA,
      siteId: siteA,
      speciesId: 'CROP_TOMATO',
    });

    const retake = await postCase(householdA, accountA, {
      mediaIds: [mediaSmallA],
      unitId: unitA,
      idempotencyKey: 'idem-retake',
    });
    expect(retake.statusCode).toBe(201);
    expect(retake.json()).toMatchObject({
      status: 'NEEDS_RETAKE',
      unitId: unitA,
      siteId: siteA,
      speciesId: 'CROP_CABBAGE_SWEET',
    });
    const retakeRetry = await postCase(householdA, accountA, {
      mediaIds: [mediaSmallA],
      unitId: unitA,
      idempotencyKey: 'idem-retake',
    });
    expect(retakeRetry.statusCode).toBe(201);
    expect(retakeRetry.json().caseId).toBe(retake.json().caseId);
    expect(
      await prisma.diagnosisCase.count({
        where: { householdId: householdA, idempotencyKey: 'idem-retake' },
      }),
    ).toBe(1);
  });

  it('routes crop from conversation/household context and leaves ambiguous households unresolved', async () => {
    const fromHousehold = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      idempotencyKey: 'crop-route-household',
    });
    expect(fromHousehold.statusCode).toBe(201);
    expect(fromHousehold.json()).toMatchObject({
      subjectDomain: 'CROP',
      speciesId: 'CROP_CABBAGE_SWEET',
    });
    const householdCase = await prisma.diagnosisCase.findUniqueOrThrow({
      where: { id: fromHousehold.json().caseId },
    });
    expect(householdCase.subjectRef).toMatchObject({
      speciesId: 'CROP_CABBAGE_SWEET',
      cropRouting: { source: 'HOUSEHOLD' },
    });

    const conversationWithSpecies = uuidv7();
    await prisma.conversation.create({
      data: {
        id: conversationWithSpecies,
        householdId: householdA,
        context: { speciesId: 'CROP_TOMATO' },
      },
    });
    const fromConversation = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      originConversationId: conversationWithSpecies,
      idempotencyKey: 'crop-route-conversation',
    });
    expect(fromConversation.statusCode).toBe(201);
    expect(fromConversation.json()).toMatchObject({
      speciesId: 'CROP_TOMATO',
    });
    const conversationCase = await prisma.diagnosisCase.findUniqueOrThrow({
      where: { id: fromConversation.json().caseId },
    });
    expect(conversationCase.subjectRef).toMatchObject({
      speciesId: 'CROP_TOMATO',
      cropRouting: { source: 'CONVERSATION' },
    });

    const farm = await prisma.farm.findFirstOrThrow({
      where: { householdId: householdA },
    });
    const secondSiteId = uuidv7();
    await prisma.site.create({
      data: {
        id: secondSiteId,
        farmId: farm.id,
        type: 'VUON',
        name: 'Vườn cà chua',
        status: 'ACTIVE',
      },
    });
    await prisma.productionUnit.create({
      data: {
        id: uuidv7(),
        siteId: secondSiteId,
        domain: 'CROP',
        speciesId: 'CROP_TOMATO',
        speciesLabel: 'Cà chua',
        catalogStatus: 'VERIFIED',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        status: 'ACTIVE',
      },
    });

    const ambiguous = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      idempotencyKey: 'crop-route-ambiguous',
    });
    expect(ambiguous.statusCode).toBe(201);
    expect(ambiguous.json()).toMatchObject({
      subjectDomain: 'CROP',
      speciesId: null,
    });
    const ambiguousCase = await prisma.diagnosisCase.findUniqueOrThrow({
      where: { id: ambiguous.json().caseId },
    });
    expect(ambiguousCase.subjectRef).toMatchObject({
      cropRouting: { source: 'UNRESOLVED' },
    });
    expect(ambiguousCase.subjectRef).not.toHaveProperty('speciesId');
  });

  it('rejects unit/site/conversation/media owned by another household', async () => {
    const otherUnit = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: unitB,
    });
    expect(otherUnit.statusCode).toBe(404);
    expect(otherUnit.json()).toMatchObject({
      code: 'PRODUCTION_UNIT_NOT_FOUND',
    });

    const otherSite = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      siteId: siteB,
    });
    expect(otherSite.statusCode).toBe(404);
    expect(otherSite.json()).toMatchObject({ code: 'SITE_NOT_FOUND' });

    const otherConversation = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      originConversationId: conversationB,
    });
    expect(otherConversation.statusCode).toBe(404);
    expect(otherConversation.json()).toMatchObject({
      code: 'CONVERSATION_NOT_FOUND',
    });

    const otherMedia = await postCase(householdA, accountA, {
      mediaIds: [mediaB],
    });
    expect(otherMedia.statusCode).toBe(403);
    expect(otherMedia.json()).toMatchObject({ code: 'MEDIA_FORBIDDEN' });

    const mismatch = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: unitA,
      siteId: siteA2,
    });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json()).toMatchObject({ code: 'UNIT_SITE_MISMATCH' });

    expect(
      await prisma.diagnosisCase.count({ where: { householdId: householdA } }),
    ).toBe(0);
    expect(
      await prisma.diagnosisCase.count({ where: { householdId: householdB } }),
    ).toBe(0);
  });

  it('upserts one current feedback per case/household and selects a candidate with ownership checks', async () => {
    const created = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: unitA,
      idempotencyKey: 'feedback-case',
    });
    expect(created.statusCode).toBe(201);
    const caseId = created.json().caseId as string;

    const firstFeedback = await app.inject({
      method: 'POST',
      url: `/api/v1/diagnosis/cases/${caseId}/feedback`,
      headers: headers(householdA, accountA),
      payload: {
        rating: 'HELPFUL',
        actualResult: 'Sâu tơ',
        note: 'Đúng triệu chứng',
      },
    });
    expect(firstFeedback.statusCode).toBe(201);
    const firstBody = firstFeedback.json();
    expect(firstBody).toMatchObject({
      caseId,
      householdId: householdA,
      rating: 'HELPFUL',
      actualResult: 'Sâu tơ',
      note: 'Đúng triệu chứng',
    });

    const secondFeedback = await app.inject({
      method: 'POST',
      url: `/api/v1/diagnosis/cases/${caseId}/feedback`,
      headers: headers(householdA, accountA),
      payload: {
        rating: 'NOT_HELPFUL',
        actualResult: 'Bệnh sương mai',
      },
    });
    expect(secondFeedback.statusCode).toBe(201);
    expect(secondFeedback.json()).toMatchObject({
      id: firstBody.id,
      caseId,
      householdId: householdA,
      rating: 'NOT_HELPFUL',
      actualResult: 'Bệnh sương mai',
      note: 'Đúng triệu chứng',
    });
    expect(await prisma.diagnosisFeedback.count({ where: { caseId } })).toBe(1);
    await expect(
      prisma.diagnosisFeedback.create({
        data: {
          id: uuidv7(),
          caseId,
          householdId: householdA,
          rating: 'HELPFUL',
        },
      }),
    ).rejects.toThrow();

    const crossFeedback = await app.inject({
      method: 'POST',
      url: `/api/v1/diagnosis/cases/${caseId}/feedback`,
      headers: headers(householdB, accountB),
      payload: { rating: 'HELPFUL' },
    });
    expect(crossFeedback.statusCode).toBe(404);
    expect(crossFeedback.json()).toMatchObject({
      code: 'DIAGNOSIS_CASE_NOT_FOUND',
    });

    await prisma.diagnosisCase.update({
      where: { id: caseId },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    const candidate1 = uuidv7();
    const candidate2 = uuidv7();
    await prisma.diagnosisCandidate.createMany({
      data: [
        {
          id: candidate1,
          caseId,
          profileId: null,
          knowledgeVersion: 1,
          label: 'Sâu tơ',
          confidence: 0.91,
          severity: 'MEDIUM',
          rank: 1,
        },
        {
          id: candidate2,
          caseId,
          profileId: null,
          knowledgeVersion: 1,
          label: 'Bệnh sương mai',
          confidence: 0.52,
          severity: 'HIGH',
          rank: 2,
        },
      ],
    });

    const selected = await app.inject({
      method: 'PATCH',
      url: `/api/v1/diagnosis/cases/${caseId}/selected-candidate`,
      headers: headers(householdA, accountA),
      payload: { selectedCandidateId: candidate2 },
    });
    expect(selected.statusCode).toBe(200);
    expect(selected.json()).toMatchObject({
      caseId,
      selectedCandidateId: candidate2,
    });
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/diagnosis/cases/${caseId}`,
      headers: headers(householdA, accountA),
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().selectedCandidateId).toBe(candidate2);

    const missingCandidate = await app.inject({
      method: 'PATCH',
      url: `/api/v1/diagnosis/cases/${caseId}/selected-candidate`,
      headers: headers(householdA, accountA),
      payload: { selectedCandidateId: uuidv7() },
    });
    expect(missingCandidate.statusCode).toBe(404);
    expect(missingCandidate.json()).toMatchObject({
      code: 'DIAGNOSIS_CANDIDATE_NOT_FOUND',
    });

    const crossSelection = await app.inject({
      method: 'PATCH',
      url: `/api/v1/diagnosis/cases/${caseId}/selected-candidate`,
      headers: headers(householdB, accountB),
      payload: { selectedCandidateId: candidate1 },
    });
    expect(crossSelection.statusCode).toBe(404);
    expect(crossSelection.json()).toMatchObject({
      code: 'DIAGNOSIS_CASE_NOT_FOUND',
    });

    const crossDetail = await app.inject({
      method: 'GET',
      url: `/api/v1/diagnosis/cases/${caseId}`,
      headers: headers(householdB, accountB),
    });
    expect(crossDetail.statusCode).toBe(404);
  });

  it('returns structured health block with latest cases, primary candidate, selected candidate and feedback', async () => {
    const emptyProfile = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
    });
    expect(emptyProfile.statusCode).toBe(200);
    expect(emptyProfile.json().health).toMatchObject({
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
          DRAFT: 0,
          QUALITY_CHECK: 0,
          ANALYZING: 0,
          COMPLETED: 0,
          NEEDS_RETAKE: 0,
          FAILED: 0,
        },
      },
      cases: [],
    });

    const older = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: unitA,
      idempotencyKey: 'health-older',
    });
    const newer = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: unitA,
      originConversationId: conversationA,
      idempotencyKey: 'health-newer',
    });
    expect(older.statusCode).toBe(201);
    expect(newer.statusCode).toBe(201);
    const olderId = older.json().caseId as string;
    const newerId = newer.json().caseId as string;
    const olderAt = new Date('2026-12-17T10:00:00.000Z');
    const newerAt = new Date('2026-12-18T10:00:00.000Z');
    await prisma.diagnosisCase.update({
      where: { id: olderId },
      data: {
        createdAt: olderAt,
        status: 'COMPLETED',
        completedAt: olderAt,
      },
    });
    await prisma.diagnosisCase.update({
      where: { id: newerId },
      data: {
        createdAt: newerAt,
        status: 'COMPLETED',
        completedAt: newerAt,
      },
    });
    const olderCandidate = uuidv7();
    await prisma.diagnosisCandidate.create({
      data: {
        id: olderCandidate,
        caseId: olderId,
        profileId: null,
        knowledgeVersion: 1,
        label: 'Bệnh sương mai',
        confidence: 0.66,
        severity: 'LOW',
        rank: 1,
      },
    });
    const primaryCandidate = uuidv7();
    const alternateCandidate = uuidv7();
    await prisma.diagnosisCandidate.createMany({
      data: [
        {
          id: primaryCandidate,
          caseId: newerId,
          profileId: null,
          knowledgeVersion: 2,
          label: 'Sâu tơ',
          confidence: 0.91,
          severity: 'HIGH',
          observedSymptoms: ['lỗ trên lá'],
          adviceRefs: ['profile-1'],
          chemicalAllowed: false,
          rank: 1,
        },
        {
          id: alternateCandidate,
          caseId: newerId,
          profileId: null,
          knowledgeVersion: 2,
          label: 'Bọ nhảy',
          confidence: 0.5,
          severity: 'MEDIUM',
          rank: 2,
        },
      ],
    });
    const selected = await app.inject({
      method: 'PATCH',
      url: `/api/v1/diagnosis/cases/${newerId}/selected-candidate`,
      headers: headers(householdA, accountA),
      payload: { selectedCandidateId: alternateCandidate },
    });
    expect(selected.statusCode).toBe(200);
    const feedback = await app.inject({
      method: 'POST',
      url: `/api/v1/diagnosis/cases/${newerId}/feedback`,
      headers: headers(householdA, accountA),
      payload: {
        rating: 'HELPFUL',
        actualResult: 'Sâu tơ',
        note: 'Khớp ảnh',
      },
    });
    expect(feedback.statusCode).toBe(201);

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdA, accountA),
    });
    expect(profile.statusCode).toBe(200);
    const health = profile.json().health;
    expect(health).toMatchObject({
      available: true,
      summary: {
        totalCases: 2,
        recentCaseCount: 2,
        latestCaseId: newerId,
        latestStatus: 'COMPLETED',
        riskLevel: 'HIGH',
        warnings: ['HIGH_SEVERITY_RISK'],
        statusCounts: {
          COMPLETED: 2,
          ANALYZING: 0,
          NEEDS_RETAKE: 0,
          FAILED: 0,
        },
      },
    });
    expect(new Date(health.summary.latestAt).toISOString()).toBe(
      newerAt.toISOString(),
    );
    expect(health.cases).toHaveLength(2);
    expect(health.cases[0]).toMatchObject({
      caseId: newerId,
      status: 'COMPLETED',
      unitId: unitA,
      siteId: siteA,
      originConversationId: conversationA,
      selectedCandidateId: alternateCandidate,
      primaryCandidate: {
        candidateId: primaryCandidate,
        label: 'Sâu tơ',
        confidence: 0.91,
        severity: 'HIGH',
        knowledgeVersion: 2,
        observedSymptoms: ['lỗ trên lá'],
        adviceRefs: ['profile-1'],
        chemicalAllowed: false,
        rank: 1,
      },
      feedback: {
        rating: 'HELPFUL',
        actualResult: 'Sâu tơ',
        note: 'Khớp ảnh',
      },
    });
    expect(health.cases[1]).toMatchObject({
      caseId: olderId,
      unitId: unitA,
      primaryCandidate: {
        candidateId: olderCandidate,
        label: 'Bệnh sương mai',
        confidence: 0.66,
        severity: 'LOW',
      },
      feedback: null,
    });

    const otherProfile = await app.inject({
      method: 'GET',
      url: '/api/v1/farm-records/profile',
      headers: headers(householdB, accountB),
    });
    expect(otherProfile.statusCode).toBe(200);
    expect(otherProfile.json().health).toMatchObject({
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
  });

  it('reads real SafetyDecision status through the diagnosis port for chemical guidance', async () => {
    const chemicalProfile = {
      id: uuidv7(),
      version: 1,
      knowledgeVersion: 2,
      commonName: 'Sâu tơ',
      severity: 'MEDIUM',
      ipmSteps: [
        {
          order: 1,
          kind: 'CHEMICAL',
          safety: {
            dosage: 'Theo nhãn',
            safeReentryHours: 24,
            preHarvestDays: 7,
          },
        },
      ],
    };
    const safetyService = new SafetyDecisionService(
      new PrismaSafetyRepository(prisma),
      new ProductCatalogService(new PrismaKnowledgeRepository(prisma)),
      { now: () => FIXED_NOW },
    );
    const adapter = new PrismaDiagnosisSafetyAdapter(safetyService);
    const outbox = new OutboxService();
    const handler = new DiagnosisAnalysisHandler(
      new PrismaDiagnosisRepository(prisma),
      {
        readForHousehold: vi.fn().mockResolvedValue({
          asset: { mime: 'image/jpeg' },
          data: Buffer.from([1, 2, 3]),
        }),
      } as unknown as MediaService,
      {
        listApprovedProfiles: vi.fn().mockResolvedValue([chemicalProfile]),
      } as unknown as PestDiseaseService,
      {
        analyze: vi.fn().mockResolvedValue({
          candidates: [
            {
              profileId: chemicalProfile.id,
              label: chemicalProfile.commonName,
              confidence: 0.9,
              observedSymptoms: ['lỗ trên lá'],
            },
          ],
          providerAvailable: true,
          modelVersion: 'vision-test',
          promptVersion: 'vision.test.v1',
          needsRetake: false,
        }),
      } as unknown as VisionAnalyzerPort,
      prisma,
      outbox,
      new OutboxHandlers(),
      new ConfidencePolicyConfigService(new ConfigService({})),
      adapter,
    );
    const createAnalyzingCase = async () => {
      const id = uuidv7();
      await prisma.diagnosisCase.create({
        data: {
          id,
          householdId: householdA,
          unitId: unitA,
          siteId: siteA,
          status: 'ANALYZING',
          mediaIds: [mediaA],
          subjectRef: { speciesId: 'CROP_CABBAGE_SWEET' },
        },
      });
      return id;
    };
    const createWindow = async (safeFrom: Date) => {
      await prisma.safetyWindow.create({
        data: {
          id: uuidv7(),
          householdId: householdA,
          unitId: unitA,
          sourceEventId: uuidv7(),
          outputType: 'PRODUCE',
          productKey: 'TEST_PRODUCT',
          productVersion: 1,
          withholdDays: 7,
          appliedAt: new Date('2026-11-01T00:00:00.000Z'),
          safeFrom,
          status: 'ACTIVE',
          policyVersion: 'safety.mvp1.1',
        },
      });
    };

    const safeStatus = await adapter.getHarvestSafety({
      householdId: householdA,
      unitId: unitA,
      siteId: siteA,
    });
    expect(safeStatus).toMatchObject({
      harvestWindowKnown: false,
      verdict: 'B',
      dataCompleteness: 0,
    });

    await createWindow(new Date('2026-11-08T00:00:00.000Z'));
    const safeCaseId = await createAnalyzingCase();
    await handler.handle({
      aggregateId: safeCaseId,
      householdId: householdA,
      payload: {},
    });
    const safeCase = await prisma.diagnosisCase.findUnique({
      where: { id: safeCaseId },
      include: { candidates: true },
    });
    expect(safeCase?.status).toBe('COMPLETED');
    expect(safeCase?.candidates[0]).toMatchObject({
      profileId: chemicalProfile.id,
      knowledgeVersion: 2,
      chemicalAllowed: true,
    });
    expect(
      await prisma.outboxEvent.count({
        where: { aggregateId: safeCaseId, type: 'diagnosis.completed' },
      }),
    ).toBe(1);

    await createWindow(new Date('2027-01-08T00:00:00.000Z'));
    const unsafeCaseId = await createAnalyzingCase();
    await handler.handle({
      aggregateId: unsafeCaseId,
      householdId: householdA,
      payload: {},
    });
    const unsafeCase = await prisma.diagnosisCase.findUnique({
      where: { id: unsafeCaseId },
      include: { candidates: true },
    });
    expect(unsafeCase?.status).toBe('COMPLETED');
    expect(unsafeCase?.candidates[0]).toMatchObject({
      profileId: chemicalProfile.id,
      chemicalAllowed: false,
    });
  });

  it('links PestDiseaseProfile to a KnowledgeItem version and keeps unlinked profiles compatible', async () => {
    const pestItemId = uuidv7();
    const careItemId = uuidv7();
    knowledgeItemIds.push(pestItemId, careItemId);
    await prisma.knowledgeItem.create({
      data: {
        id: pestItemId,
        kind: 'PEST_DISEASE',
        title: 'Phòng trừ sâu tơ trên cải ngọt',
        summary: 'Tóm tắt',
        content: [{ type: 'paragraph', text: 'Nội dung' }],
        scope: { speciesIds: ['CROP_CABBAGE_SWEET'] },
        sources: [{ title: 'Nguồn' }],
        status: 'APPROVED',
        version: 3,
        authorId: accountA,
      },
    });
    await prisma.knowledgeItem.create({
      data: {
        id: careItemId,
        kind: 'CARE_NOTE',
        title: 'Tưới nước',
        summary: 'Tóm tắt',
        content: [{ type: 'paragraph', text: 'Nội dung' }],
        scope: { all: true },
        sources: [{ title: 'Nguồn' }],
        status: 'APPROVED',
        version: 1,
        authorId: accountA,
      },
    });
    const service = new PestDiseaseService(
      new PrismaKnowledgeRepository(prisma),
    );
    const baseProfile = {
      speciesIds: ['CROP_CABBAGE_SWEET'],
      commonName: 'Sâu tơ',
      symptomTags: ['lỗ trên lá'],
      severity: 'MEDIUM',
      spreadRisk: 'HIGH',
      ipmSteps: [{ order: 1, kind: 'MANUAL', instruction: 'Bắt sâu' }],
      sources: [{ title: 'Hồ sơ sâu tơ' }],
      scope: { speciesIds: ['CROP_CABBAGE_SWEET'] },
    };

    const linked = await service.createProfile(accountA, {
      ...baseProfile,
      knowledgeItemId: pestItemId,
    });
    expect(linked).toMatchObject({
      knowledgeItemId: pestItemId,
      knowledgeVersion: 3,
    });
    const stored = await prisma.pestDiseaseProfile.findUnique({
      where: { id: linked.id },
    });
    expect(stored).toMatchObject({
      knowledgeItemId: pestItemId,
      knowledgeVersion: 3,
    });

    await expect(
      service.createProfile(accountA, {
        ...baseProfile,
        knowledgeItemId: pestItemId,
        knowledgeVersion: 2,
      }),
    ).rejects.toMatchObject({ code: 'KNOWLEDGE_VERSION_MISMATCH' });
    await expect(
      service.createProfile(accountA, {
        ...baseProfile,
        knowledgeItemId: careItemId,
      }),
    ).rejects.toMatchObject({ code: 'KNOWLEDGE_ITEM_KIND_MISMATCH' });
    await expect(
      service.createProfile(accountA, {
        ...baseProfile,
        knowledgeItemId: uuidv7(),
      }),
    ).rejects.toMatchObject({ code: 'KNOWLEDGE_ITEM_NOT_FOUND' });
    await expect(
      service.createProfile(accountA, {
        ...baseProfile,
        knowledgeVersion: 2,
      }),
    ).rejects.toMatchObject({ code: 'KNOWLEDGE_ITEM_REQUIRED' });

    const unlinked = await service.createProfile(accountA, baseProfile);
    expect(unlinked).toMatchObject({
      knowledgeItemId: null,
      knowledgeVersion: null,
    });

    await expect(
      service.createProfile(accountA, {
        ...baseProfile,
        domain: 'LIVESTOCK',
      }),
    ).rejects.toMatchObject({ code: 'SPECIES_DOMAIN_MISMATCH' });
    await expect(
      service.createProfile(accountA, {
        ...baseProfile,
        speciesIds: ['CROP_CABBAGE_SWEET', 'LIVESTOCK_CHICKEN'],
      }),
    ).rejects.toMatchObject({ code: 'SPECIES_DOMAIN_MISMATCH' });
    const livestockProfile = await service.createProfile(accountA, {
      ...baseProfile,
      speciesIds: ['LIVESTOCK_CHICKEN'],
      scope: { speciesIds: ['LIVESTOCK_CHICKEN'] },
      commonName: 'Bệnh Newcastle',
    });
    expect(livestockProfile.domain).toBe('LIVESTOCK');
  });

  it('derives subjectDomain for LIVESTOCK/AQUA units and rejects cross-domain mismatches', async () => {
    const farm = await prisma.farm.findFirstOrThrow({
      where: { householdId: householdA },
    });
    const siteId = uuidv7();
    const chickenUnitId = uuidv7();
    await prisma.site.create({
      data: {
        id: siteId,
        farmId: farm.id,
        type: 'CHUONG',
        name: 'Chuồng gà',
        status: 'ACTIVE',
      },
    });
    await prisma.productionUnit.create({
      data: {
        id: chickenUnitId,
        siteId,
        domain: 'LIVESTOCK',
        speciesId: 'LIVESTOCK_CHICKEN',
        speciesLabel: 'Gà',
        catalogStatus: 'VERIFIED',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        status: 'ACTIVE',
      },
    });

    const fromUnit = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: chickenUnitId,
      idempotencyKey: 'domain-livestock-1',
    });
    expect(fromUnit.statusCode).toBe(201);
    expect(fromUnit.json()).toMatchObject({
      subjectDomain: 'LIVESTOCK',
      unitId: chickenUnitId,
      siteId,
      speciesId: 'LIVESTOCK_CHICKEN',
    });

    const fromDomain = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      domain: 'AQUA',
      speciesId: 'AQUA_SHRIMP',
      idempotencyKey: 'domain-aqua-1',
    });
    expect(fromDomain.statusCode).toBe(201);
    expect(fromDomain.json()).toMatchObject({
      subjectDomain: 'AQUA',
      speciesId: 'AQUA_SHRIMP',
    });

    const unitMismatch = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      unitId: chickenUnitId,
      domain: 'AQUA',
    });
    expect(unitMismatch.statusCode).toBe(400);
    expect(unitMismatch.json()).toMatchObject({
      code: 'DIAGNOSIS_DOMAIN_MISMATCH',
    });

    const speciesMismatch = await postCase(householdA, accountA, {
      mediaIds: [mediaA],
      domain: 'CROP',
      speciesId: 'AQUA_SHRIMP',
    });
    expect(speciesMismatch.statusCode).toBe(400);
    expect(speciesMismatch.json()).toMatchObject({
      code: 'DIAGNOSIS_DOMAIN_MISMATCH',
    });
  });
});
