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
import { PrismaCaptureRepository } from '../../infrastructure/prisma-capture.repository.js';
import { CaptureService } from '../capture.service.js';

const url = integrationDatabaseUrl();

/** One crop from its schedule to the evaluation of what was picked. */
(url ? describe : describe.skip)('Garden loop integration', () => {
  const prisma = new PrismaClient({
    datasources: { db: { url: url ?? '' } },
  }) as unknown as PrismaService;
  const extract = vi.fn();
  const templateId = uuidv7();
  const NOW = new Date('2026-12-18T03:00:00.000Z');
  const today = toVietnamDateString(NOW);
  const day = (offset: number) => addDaysToDateString(today, offset);
  let actor: { accountId: string; householdId: string };
  let unitId: string;
  let siteId: string;
  let capture: CaptureService;
  let records: FarmRecordsService;
  let care: CarePlanningService;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    actor = { accountId: uuidv7(), householdId: uuidv7() };
    await prisma.account.create({
      data: {
        id: actor.accountId,
        loginIdentifier: `garden-loop-${actor.accountId}@test.local`,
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
    const farm = await prisma.farm.create({
      data: {
        id: uuidv7(),
        householdId: actor.householdId,
        displayName: 'Vườn khép kín',
        type: 'GARDEN',
        provinceCode: '01',
        communeCode: '00004',
      },
    });
    siteId = uuidv7();
    await prisma.site.create({
      data: {
        id: siteId,
        farmId: farm.id,
        type: 'LUONG',
        name: 'Luống A',
        areaM2: 10,
      },
    });
    unitId = uuidv7();
    await prisma.productionUnit.create({
      data: {
        id: unitId,
        siteId,
        domain: 'CROP',
        speciesLabel: 'Rau vòng lặp',
        startDate: new Date(`${day(-10)}T00:00:00+07:00`),
        areaM2: 10,
      },
    });
    const work = (
      taskType: string,
      offsetDays: number,
      safetyRequired = false,
    ) => ({
      taskType,
      offsetDays,
      title: taskType === 'harvest' ? 'Thu hoạch' : 'Tưới',
      safetyRequired,
    });
    await prisma.careTemplate.create({
      data: {
        id: templateId,
        code: `LOOP_${templateId}`,
        name: 'Quy trình vòng lặp',
        version: 1,
        status: 'APPROVED',
        scope: { speciesLabels: ['Rau vòng lặp'], speciesIds: [] },
        stages: [
          {
            name: 'Gieo trồng',
            tasks: [work('watering', 1), work('watering', 5)],
          },
          {
            name: 'Chăm sóc',
            tasks: [
              work('watering', 8),
              work('watering', 10),
              work('watering', 12),
              work('harvest', 17, true),
            ],
          },
        ],
      } as never,
    });
    const clock = { now: () => NOW };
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
    await prisma.careTemplate.deleteMany({ where: { id: templateId } });
    await prisma.eventLog.deleteMany({ where: own });
    await prisma.productionUnit.deleteMany({ where: { siteId } });
    await prisma.site.deleteMany({ where: { id: siteId } });
    await prisma.farm.deleteMany({ where: own });
    await prisma.household.deleteMany({ where: { id: actor.householdId } });
    await prisma.account.deleteMany({ where: { id: actor.accountId } });
    await prisma.$disconnect();
    vi.useRealTimers();
  });

  async function say(intent: string, text: string, answers: string[] = []) {
    extract.mockResolvedValue({
      mode: 'LOG',
      confidence: 1,
      items: [{ intent, slots: {}, confidence: 1, rawQuote: text }],
      meta: { modelVersion: 'test', promptVersion: 'test' },
    });
    const created = await capture.createSession(actor, {});
    let session = await capture.submitTurn(actor, created.sessionId, { text });
    for (const answer of answers) {
      expect(session.state).toBe('CLARIFYING');
      session = await capture.submitTurn(actor, created.sessionId, {
        text: answer,
      });
    }
    return session;
  }
  const save = (session: { sessionId: string; draftVersion: number }) =>
    capture.confirm(actor, session.sessionId, {
      draftVersion: session.draftVersion,
      idempotencyKey: `loop-${session.sessionId}`,
    });
  const tasks = () =>
    prisma.careTask.findMany({
      where: { unitId },
      orderBy: { dueDate: 'asc' },
    });

  it('offers a schedule for a crop without one and creates it', async () => {
    const [before] = (await records.getProfile(actor.householdId)).growth;
    expect(before).toMatchObject({
      ageDays: 10,
      hasPlan: false,
      canPlan: true,
    });
    const session = await say(
      'request_care_plan',
      'Tạo lịch chăm sóc rau vòng lặp',
    );
    expect(session.state).toBe('CONFIRMING');
    await save(session);
    // Made ten days after sowing, the plan leaves out the days already gone.
    const planned = await tasks();
    expect(planned.map((task) => task.dueDate)).toEqual(
      [day(0), day(2), day(7)].map(dateStringToUtcDate),
    );
    // The waterings a plan made on sowing day would have left open.
    const [first] = planned;
    if (!first) throw new Error('missing task');
    await prisma.careTask.createMany({
      data: [-9, -5, -2].map((offset) => ({
        id: uuidv7(),
        planId: first.planId,
        unitId,
        title: 'Tưới',
        taskType: 'watering',
        dueDate: dateStringToUtcDate(day(offset)),
      })),
    });
  });

  it('shows the estimated stage and harvest day', async () => {
    const [unit] = (await records.getProfile(actor.householdId)).growth;
    expect(unit).toMatchObject({
      hasPlan: true,
      canPlan: false,
      growth: { estimated: true, stageIndex: 1, expectedHarvestDate: day(7) },
    });
  });

  it('asks which of the open waterings was done and closes only that one', async () => {
    const session = await say(
      'log_care_event',
      'Hôm nay đã tưới rau vòng lặp',
      ['hôm nay'],
    );
    expect(session.state).toBe('CONFIRMING');
    expect(session.assistantQuestion).toContain('Đánh dấu xong việc: Tưới');
    await save(session);
    const done = (await tasks()).filter((task) => task.status === 'DONE');
    expect(done).toHaveLength(1);
    expect(done[0]?.dueDate).toEqual(dateStringToUtcDate(today));
    expect(done[0]?.completedEventId).toBeTruthy();
  });

  it('still saves the entry when a task was ticked meanwhile', async () => {
    const session = await say('log_care_event', 'Vừa tưới rau vòng lặp', [
      'cả ba việc',
    ]);
    const [first] = await tasks();
    await prisma.careTask.update({
      where: { id: first?.id },
      data: { status: 'SKIPPED' },
    });
    await expect(save(session)).resolves.toMatchObject({ status: 'COMMITTED' });
    expect((await tasks()).map((task) => task.status)).toEqual([
      'SKIPPED',
      'DONE',
      'DONE',
      'DONE',
      'PENDING',
      'PENDING',
    ]);
  });

  it('records a harvest with its amount, quality and unknown safety', async () => {
    const session = await say(
      'record_harvest',
      'Hôm nay hái 5 kg rau vòng lặp để nhà ăn',
      ['tốt'],
    );
    expect(session.state).toBe('CONFIRMING');
    await save(session);
    const { harvest } = await records.getProfile(actor.householdId);
    expect(harvest.units[0]).toMatchObject({
      unitId,
      totals: [{ quantity: 5, unit: 'kg', approx: false }],
      yieldKgPerM2: 0.5,
      qualityCounts: { good: 1 },
      records: [{ purpose: 'family', safety: 'UNKNOWN' }],
    });
    expect((await tasks()).at(-1)?.status).toBe('DONE');
  });

  it('warns before saving a harvest inside the waiting time, and marks it', async () => {
    const eventId = uuidv7();
    await prisma.eventLog.create({
      data: {
        id: eventId,
        householdId: actor.householdId,
        unitId,
        siteId,
        eventType: 'PESTICIDE_APPLICATION',
        occurredAt: new Date(NOW.getTime() - 2 * 86_400_000),
        timePrecision: 'EXACT',
        source: 'MANUAL',
        payload: { outputType: 'PRODUCE' },
        createdBy: actor.accountId,
      },
    });
    await prisma.safetyWindow.create({
      data: {
        id: uuidv7(),
        householdId: actor.householdId,
        unitId,
        sourceEventId: eventId,
        outputType: 'PRODUCE',
        productKey: 'TEST',
        productVersion: 1,
        withholdDays: 7,
        appliedAt: new Date(NOW.getTime() - 2 * 86_400_000),
        safeFrom: new Date(NOW.getTime() + 5 * 86_400_000),
        policyVersion: 'test',
      },
    });
    const session = await say(
      'record_harvest',
      'Hôm nay hái 3 kg rau vòng lặp loại khá',
    );
    expect(session.assistantQuestion).toContain('Chưa hết thời gian cách ly');
    await save(session);
    const { harvest } = await records.getProfile(actor.householdId);
    expect(harvest.units[0]).toMatchObject({
      totals: [{ quantity: 8 }],
      safetyCounts: { UNKNOWN: 1, WITHIN_WITHHOLD: 1, CLEAR: 0 },
    });
    // The spraying came after this one, so it does not count against it.
    const earlier = await capture.recordHarvest(actor, {
      id: uuidv7(),
      unitId,
      harvestedAt: day(-4),
      quantity: 1,
      quantityUnit: 'kg',
    });
    expect(earlier.safety).toMatchObject({ status: 'UNKNOWN' });
  });

  it('ends the season once, however often the form is sent', async () => {
    const plan = await say(
      'request_care_plan',
      'Tạo lịch chăm sóc rau vòng lặp',
    );
    await save(plan);
    const input = {
      id: uuidv7(),
      unitId,
      harvestedAt: today,
      quantity: 2,
      quantityUnit: 'kg',
      finished: true,
    };
    expect(await capture.recordHarvest(actor, input)).toMatchObject({
      replayed: false,
    });
    expect(await capture.recordHarvest(actor, input)).toMatchObject({
      replayed: true,
    });
    const profile = await records.getProfile(actor.householdId);
    expect(profile.harvest.units[0]).toMatchObject({
      count: 4,
      totals: [{ quantity: 11 }],
    });
    expect(profile.plan.activePlans).toEqual([]);
    expect(await care.listOpenTasks(actor.householdId)).toEqual([]);
    expect(
      (await prisma.productionUnit.findUnique({ where: { id: unitId } }))
        ?.status,
    ).toBe('HARVESTED');
    expect(
      await prisma.carePlan.count({ where: { unitId, status: 'COMPLETED' } }),
    ).toBe(1);
  });

  it('refuses another household and a day that has not come', async () => {
    const input = { id: uuidv7(), unitId, harvestedAt: day(2) };
    await expect(capture.recordHarvest(actor, input)).rejects.toMatchObject({
      code: 'INVALID_HARVEST_DATE',
    });
    await expect(
      capture.recordHarvest(
        { ...actor, householdId: uuidv7() },
        { ...input, harvestedAt: today },
      ),
    ).rejects.toMatchObject({ code: 'PRODUCTION_UNIT_NOT_FOUND' });
  });

  it('asks about a flock in its own words and still warns about the meat', async () => {
    const flockId = uuidv7();
    await prisma.productionUnit.create({
      data: {
        id: flockId,
        siteId,
        domain: 'LIVESTOCK',
        speciesLabel: 'Gà',
        startDate: new Date(`${day(-60)}T00:00:00+07:00`),
      },
    });
    const eventId = uuidv7();
    await prisma.eventLog.create({
      data: {
        id: eventId,
        householdId: actor.householdId,
        unitId: flockId,
        siteId,
        eventType: 'PESTICIDE_APPLICATION',
        occurredAt: new Date(NOW.getTime() - 86_400_000),
        timePrecision: 'EXACT',
        source: 'MANUAL',
        payload: { outputType: 'MEAT' },
        createdBy: actor.accountId,
      },
    });
    await prisma.safetyWindow.create({
      data: {
        id: uuidv7(),
        householdId: actor.householdId,
        unitId: flockId,
        sourceEventId: eventId,
        outputType: 'MEAT',
        productKey: 'TEST',
        productVersion: 1,
        withholdDays: 7,
        appliedAt: new Date(NOW.getTime() - 86_400_000),
        safeFrom: new Date(NOW.getTime() + 6 * 86_400_000),
        policyVersion: 'test',
      },
    });
    const text = 'Tôi muốn khai báo thu hoạch một đàn gà';
    expect(await say('record_harvest', text)).toMatchObject({
      assistantQuestion:
        'Bạn xuất chuồng bao nhiêu con gà? Nói số con hay số kg đều được.',
      options: [{ value: 'unknown', label: 'Chưa đếm' }],
    });
    const done = await say('record_harvest', text, ['20', 'tốt']);
    expect(done.state).toBe('CONFIRMING');
    expect(done.assistantQuestion).toContain('20 con');
    expect(done.assistantQuestion).toContain('Chưa hết thời gian cách ly');
  });

  describe('một câu của LLM trên bản nháp đang mở', () => {
    const productId = uuidv7();
    let bedId: string;
    beforeAll(async () => {
      bedId = uuidv7();
      await prisma.productionUnit.create({
        data: {
          id: bedId,
          siteId,
          domain: 'CROP',
          speciesLabel: 'Rau muống',
          startDate: new Date(`${day(-10)}T00:00:00+07:00`),
        },
      });
      await prisma.product.create({
        data: {
          id: productId,
          productKey: `LOOP_${productId}`,
          name: `ThuocThu ${productId.slice(-6)}`,
          activeIngredient: 'thử',
          status: 'APPROVED',
        },
      });
    });
    afterAll(async () => {
      await prisma.product.deleteMany({ where: { id: productId } });
    });
    const drafts = (sessionId: string) =>
      prisma.entityDraft.findMany({
        where: { sessionId },
        orderBy: { createdAt: 'asc' },
      });
    const instead = (draftVersion: number) => {
      const text = `tôi phun ThuocThu ${productId.slice(-6)} chứ có tưới đâu`;
      return [
        { text },
        {
          planned: {
            draftVersion,
            changes: [
              {
                field: 'activity' as const,
                action: 'DROP' as const,
                said: 'có tưới đâu',
              },
            ],
            newItems: [
              {
                intent: 'record_input_application',
                slots: {},
                confidence: 1,
                rawQuote: text,
              },
            ],
          },
        },
      ] as const;
    };

    it('đổi tưới thành phun, giữ luống, chưa lưu gì', async () => {
      const card = await say('log_care_event', 'Hôm nay tôi tưới rau muống');
      expect(card.state).toBe('CONFIRMING');
      extract.mockClear();
      const events = () => prisma.eventLog.count({ where: { unitId: bedId } });
      const session = await capture.submitTurn(
        actor,
        card.sessionId,
        ...instead(card.draftVersion),
      );
      expect(session).toMatchObject({
        state: 'CONFIRMING',
        draftVersion: card.draftVersion + 1,
        planned: { changed: true, problems: [], emptied: false },
      });
      expect(
        (await drafts(card.sessionId)).map((draft) => draft.payload),
      ).toEqual([
        expect.objectContaining({
          intent: 'record_input_application',
          eventType: 'pesticide_application',
          productKey: `LOOP_${productId}`,
          unitId: bedId,
          appliedAt: today,
        }),
      ]);
      expect(extract).not.toHaveBeenCalled();
      expect(await events()).toBe(0);
    });

    it('bản nháp đã đổi hoặc đã lưu thì không đổi gì, không mở phiên mới', async () => {
      const card = await say('log_care_event', 'Hôm nay tôi tưới rau muống');
      const before = await drafts(card.sessionId);
      const sessions = () =>
        prisma.captureSession.count({
          where: { householdId: actor.householdId },
        });
      const opened = await sessions();
      await expect(
        capture.submitTurn(
          actor,
          card.sessionId,
          ...instead(card.draftVersion - 1),
        ),
      ).rejects.toMatchObject({ code: 'DRAFT_VERSION_CONFLICT' });
      expect(await drafts(card.sessionId)).toEqual(before);
      await save(card);
      const saved = await prisma.eventLog.findMany({
        where: { unitId: bedId },
      });
      await expect(
        capture.submitTurn(
          actor,
          card.sessionId,
          ...instead(card.draftVersion),
        ),
      ).rejects.toMatchObject({ code: 'INVALID_CAPTURE_STATE' });
      expect(
        await prisma.eventLog.findMany({ where: { unitId: bedId } }),
      ).toEqual(saved);
      expect(await sessions()).toBe(opened);
    });

    it('câu sửa chưa đọc được thì hỏi lại, không cho lưu', async () => {
      const card = await say('log_care_event', 'Hôm nay tôi tưới rau muống');
      const asked = await capture.submitTurn(
        actor,
        card.sessionId,
        { text: 'à hôm thứ hai ấy' },
        {
          planned: {
            draftVersion: card.draftVersion,
            changes: [{ field: 'date', action: 'SET', said: 'hôm thứ hai' }],
            newItems: [],
          },
        },
      );
      expect(asked).toMatchObject({
        state: 'CLARIFYING',
        assistantQuestion: 'Mình chưa nghe rõ ngày. Bạn nói lại giúp mình nhé.',
      });
      await expect(save(asked)).rejects.toMatchObject({
        code: 'INVALID_CAPTURE_STATE',
      });
      const fixed = await capture.submitTurn(
        actor,
        card.sessionId,
        { text: 'hôm qua' },
        {
          planned: {
            draftVersion: asked.draftVersion,
            changes: [{ field: 'date', action: 'SET', said: 'hôm qua' }],
            newItems: [],
          },
        },
      );
      expect(fixed.state).toBe('CONFIRMING');
    });
  });
});
