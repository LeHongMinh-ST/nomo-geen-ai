import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import type { PrismaService } from '../../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../../shared/outbox/outbox.service.js';
import { integrationDatabaseUrl } from '../../../../shared/testing/integration-db.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  toVietnamDateString,
} from '../../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../../access-household/application/household.service.js';
import { PrismaAccessRepository } from '../../../access-household/infrastructure/prisma-access.repository.js';
import { CarePlanningService } from '../../../care-planning/application/care-planning.service.js';
import { PrismaDiagnosisHealthReader } from '../../../diagnosis/infrastructure/prisma-diagnosis-health.reader.js';
import { FarmRecordsService } from '../../../farm-records/application/farm-records.service.js';
import { PrismaFarmRecordsRepository } from '../../../farm-records/infrastructure/prisma-farm-records.repository.js';
import { ProductCatalogService } from '../../../knowledge/application/product-catalog.service.js';
import { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import { PrismaKnowledgeRepository } from '../../../knowledge/infrastructure/prisma-knowledge.repository.js';
import { SafetyDecisionService } from '../../../safety-decision/application/safety-decision.service.js';
import { PrismaSafetyRepository } from '../../../safety-decision/infrastructure/prisma-safety.repository.js';
import { guardPlannedCrops } from '../../domain/planned-crop-guard.js';
import { PrismaCaptureRepository } from '../../infrastructure/prisma-capture.repository.js';
import { CaptureService } from '../capture.service.js';

const url = integrationDatabaseUrl();

/** A garden the user only plans to plant, up to its first reminders. */
(url ? describe : describe.skip)('Planned garden integration', () => {
  const prisma = new PrismaClient({
    datasources: { db: { url: url ?? '' } },
  }) as unknown as PrismaService;
  const extract = vi.fn();
  const today = toVietnamDateString(new Date());
  const day = (offset: number) => addDaysToDateString(today, offset);
  let actor: { accountId: string; householdId: string };
  let capture: CaptureService;
  let records: FarmRecordsService;
  let care: CarePlanningService;

  beforeAll(async () => {
    actor = { accountId: uuidv7(), householdId: uuidv7() };
    await prisma.account.create({
      data: {
        id: actor.accountId,
        loginIdentifier: `planned-garden-${actor.accountId}@test.local`,
        passwordHash: 'not-a-real-hash',
        role: 'USER',
        status: 'ACTIVE',
      },
    });
    await prisma.household.create({
      data: {
        id: actor.householdId,
        ownerAccountId: actor.accountId,
        displayName: 'Hộ khép kín',
        provinceCode: '01',
        communeCode: '00004',
        status: 'ARCHIVED',
      },
    });
    const clock = { now: () => new Date() };
    const households = new HouseholdService(new PrismaAccessRepository(prisma));
    const knowledge = new PrismaKnowledgeRepository(prisma);
    const catalog = new ReferenceCatalogService(knowledge);
    const products = new ProductCatalogService(knowledge);
    const safety = new SafetyDecisionService(
      new PrismaSafetyRepository(prisma),
      products,
      clock,
    );
    care = new CarePlanningService(
      prisma,
      new OutboxService(),
      households,
      clock,
      safety,
    );
    records = new FarmRecordsService(
      new PrismaFarmRecordsRepository(prisma),
      new PrismaDiagnosisHealthReader(prisma),
      care,
      safety,
    );
    capture = new CaptureService(
      new PrismaCaptureRepository(prisma),
      prisma,
      new OutboxService(),
      new ConfigService({ CAPTURE_SESSION_TTL_MINUTES: 60 }),
      { extract } as never,
      catalog,
      households,
      records,
      care,
      products,
      safety,
    );
  });

  afterAll(async () => {
    const own = { householdId: actor.householdId };
    await prisma.outboxEvent.deleteMany({ where: own });
    await prisma.captureSession.deleteMany({ where: own });
    await prisma.safetyWindow.deleteMany({ where: own });
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'ALTER TABLE "SafetyCheck" DISABLE TRIGGER "SafetyCheck_append_only"',
      );
      await tx.safetyCheck.deleteMany({ where: own });
      await tx.$executeRawUnsafe(
        'ALTER TABLE "SafetyCheck" ENABLE TRIGGER "SafetyCheck_append_only"',
      );
    });
    await prisma.carePlan.deleteMany({ where: own });
    await prisma.eventLog.deleteMany({ where: own });
    await prisma.productionUnit.deleteMany({
      where: { site: { farm: own } },
    });
    await prisma.site.deleteMany({ where: { farm: own } });
    await prisma.farm.deleteMany({ where: own });
    await prisma.household.deleteMany({ where: { id: actor.householdId } });
    await prisma.account.deleteMany({ where: { id: actor.accountId } });
    await prisma.$disconnect();
  });

  async function talk(texts: string[]) {
    extract.mockImplementation(async (text: string) =>
      guardPlannedCrops(text, {
        mode: 'UNKNOWN',
        confidence: 0,
        items: [],
        meta: { modelVersion: 'test', promptVersion: 'test' },
      } as never),
    );
    const created = await capture.createSession(actor, {});
    let session = await capture.getSession(actor, created.sessionId);
    for (const text of texts) {
      session = await capture.submitTurn(actor, created.sessionId, { text });
    }
    return session;
  }
  const units = () =>
    prisma.productionUnit.findMany({
      where: { site: { farm: { householdId: actor.householdId } } },
      orderBy: { speciesLabel: 'asc' },
    });

  it('keeps both crops, the purpose and the answers, and saves them once', async () => {
    let session = await talk([
      'Tôi có một mảnh vườn khoảng 100m², muốn trồng rau cải và rau muống để gia đình ăn.',
    ]);
    expect(session.assistantQuestion).toContain('tên hồ sơ vườn');
    const say = async (text: string) => {
      session = await capture.submitTurn(actor, session.sessionId, { text });
    };
    await say('Vườn nhà, ở Hà Nội, phường Ba Đình');
    expect(session.assistantQuestion).toContain('dự kiến trồng khi nào');
    await say('Chưa biết');
    expect(session.state).toBe('CLARIFYING');
    expect(session.assistantQuestion).toContain('Đất hiện tại');
    await say('Chưa biết');
    expect(session.assistantQuestion).toContain('phân bón hay thuốc');
    await say('Chưa biết');
    expect(session.state).toBe('CONFIRMING');
    const profile = session.drafts.find(
      (draft) => draft.entityType === 'FARM_PROFILE',
    );
    expect(profile?.payload).toMatchObject({
      areaM2: 100,
      displayName: 'Vườn nhà',
      purpose: 'Tự cung tự cấp',
    });

    // The day chosen on the garden card moves the crops that followed it.
    session = await capture.correctField(actor, session.sessionId, {
      draftId: String(profile?.draftId),
      path: 'expectedStartAt',
      value: day(3),
    });
    const edited = session.drafts.find(
      (draft) => draft.entityType === 'FARM_PROFILE',
    );
    await expect(
      capture.correctField(actor, session.sessionId, {
        draftId: String(edited?.draftId),
        path: 'expectedStartAt',
        value: '31/02',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_START_DATE' });
    const commit = await capture.confirm(actor, session.sessionId, {
      draftVersion: session.draftVersion,
      idempotencyKey: `planned-${session.sessionId}`,
    });
    expect(commit.status).toBe('COMMITTED');
    expect(
      (await units()).map((unit) => [
        unit.speciesLabel,
        unit.startDate.toISOString().slice(0, 10),
        unit.areaM2,
      ]),
    ).toEqual([
      ['Rau cải', day(3), null],
      ['Rau muống', day(3), null],
    ]);
    // Nothing is in the ground yet.
    expect(await prisma.eventLog.count({ where: actorHousehold() })).toBe(0);
    const { growth } = await records.getProfile(actor.householdId);
    expect(growth.map((unit) => [unit.ageDays, unit.canPlan])).toEqual([
      [-3, true],
      [-3, true],
    ]);
  });

  it('schedules from the day picked on the plan card', async () => {
    const [cabbage] = await units();
    const draft = await care.buildCaptureDraft({
      householdId: actor.householdId,
      requestedUnitId: cabbage?.id,
      startDate: day(5),
      source: 'user_text',
    });
    const tasks = draft.payload.tasks as Array<Record<string, string>>;
    const due = (title: string) =>
      tasks.find((task) => task.title === title)?.dueDate;
    expect(due('Gieo hạt / trồng cây con')).toBe(day(5));
    expect(due('Kiểm tra độ ẩm đất')).toBe(day(8));
    expect(due('Kiểm tra nảy mầm')).toBe(day(12));

    extract.mockResolvedValue({
      mode: 'PLAN',
      confidence: 1,
      items: [{ intent: 'request_care_plan', slots: {}, confidence: 1 }],
      meta: { modelVersion: 'test', promptVersion: 'test' },
    });
    const created = await capture.createSession(actor, {});
    let session = await capture.submitTurn(actor, created.sessionId, {
      text: 'Tạo lịch chăm sóc rau cải',
    });
    session = await capture.correctField(actor, session.sessionId, {
      draftId: String(session.drafts[0]?.draftId),
      path: 'startDate',
      value: day(5),
    });
    await capture.confirm(actor, session.sessionId, {
      draftVersion: session.draftVersion,
      idempotencyKey: `planned-${session.sessionId}`,
    });
    const stored = await prisma.careTask.findMany({
      where: { unitId: cabbage?.id },
      orderBy: { dueDate: 'asc' },
    });
    expect(stored).toHaveLength(12);
    expect(stored[0]).toMatchObject({
      stage: 'Gieo trồng',
      dueDate: dateStringToUtcDate(day(5)),
    });
    expect((await units())[0]?.startDate).toEqual(dateStringToUtcDate(day(5)));
  });

  it('really planting there starts the planned crop instead of adding one', async () => {
    const water = (await units())[1];
    const site = await prisma.site.findUniqueOrThrow({
      where: { id: water?.siteId },
    });
    extract.mockResolvedValue({
      mode: 'LOG',
      confidence: 1,
      items: [
        {
          intent: 'create_crop_planting',
          slots: { speciesLabel: 'Rau muống', domain: 'CROP' },
          confidence: 1,
          rawQuote: `Hôm nay trồng rau muống ở ${site.name}`,
        },
      ],
      meta: { modelVersion: 'test', promptVersion: 'test' },
    });
    const created = await capture.createSession(actor, {});
    let session = await capture.submitTurn(actor, created.sessionId, {
      text: `Hôm nay trồng rau muống ở ${site.name}`,
    });
    expect(session.assistantQuestion).toContain('đã có rồi');
    session = await capture.submitTurn(actor, created.sessionId, {
      text: 'Ghi vào đó',
    });
    expect(session.state).toBe('CONFIRMING');
    await capture.confirm(actor, session.sessionId, {
      draftVersion: session.draftVersion,
      idempotencyKey: `planned-${session.sessionId}`,
    });
    const after = await units();
    expect(after).toHaveLength(2);
    expect(after[1]?.startDate.toISOString().slice(0, 10)).toBe(today);

    // In the ground now, so its schedule can no longer pretend another day.
    await expect(
      care.buildCaptureDraft({
        householdId: actor.householdId,
        requestedUnitId: water?.id,
        startDate: day(4),
        source: 'user_text',
      }),
    ).rejects.toMatchObject({ code: 'CROP_ALREADY_PLANTED' });
  });

  function actorHousehold() {
    return { householdId: actor.householdId };
  }
});
