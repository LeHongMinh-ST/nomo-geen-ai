import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  accountA,
  accountB,
  app,
  care,
  cleanupCareIntegration,
  confirmCapture,
  createCarePlan,
  createUnit,
  headers,
  householdA,
  householdB,
  integrationDbAvailable,
  prisma,
  provinceA,
  resetCareIntegration,
  run,
  setupCareIntegration,
  siteA,
  startCaptureTurn,
  teardownCareIntegration,
  unitA,
} from '../../../../../test/care-planning-harness.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { SEED_CARE_TEMPLATE_IDS } from '../../domain/care-template-seed.js';

const describeDb = integrationDbAvailable ? describe : describe.skip;

describeDb('CarePlanning draft/confirm integration', () => {
  beforeAll(setupCareIntegration);
  afterAll(teardownCareIntegration);
  beforeEach(resetCareIntegration);
  afterEach(cleanupCareIntegration);

  it('builds a deterministic CARE_PLAN draft and only creates plan/tasks on confirm', async () => {
    const { sessionId, body } = await startCaptureTurn(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    expect(body.state).toBe('CONFIRMING');
    expect(body.drafts).toHaveLength(1);
    const draft = body.drafts[0];
    expect(draft.entityType).toBe('CARE_PLAN');
    expect(draft.payload).toMatchObject({
      intent: 'request_care_plan',
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 3,
      startDate: '2026-12-10',
    });
    expect(draft.payload.contextSnapshot).toMatchObject({
      policyVersion: 'care.mvp1.v1',
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 3,
      startDate: '2026-12-10',
      plantingSkipped: false,
      weather: { available: true, source: 'test-weather' },
    });
    const tasks = draft.payload.tasks as Array<{
      title: string;
      taskType: string;
      dueDate: string;
      dueTime?: string;
      safetyRequired: boolean;
      instructions?: string;
    }>;
    expect(tasks).toHaveLength(21);
    // Sown on 10/12 and planned on 18/12: from today up to the harvest.
    expect(tasks[0]?.dueDate).toBe('2026-12-18');
    expect(tasks.at(-1)).toMatchObject({
      taskType: 'harvest',
      dueDate: '2027-01-11',
    });
    expect(tasks.some((task) => task.taskType === 'planting')).toBe(false);
    expect(
      tasks
        .filter((task) => task.safetyRequired)
        .map((task) => task.taskType)
        .sort(),
    ).toEqual(['fertilize', 'fertilize', 'harvest']);
    const firstWatering = tasks.find(
      (task) => task.taskType === 'watering' && task.dueDate === '2026-12-18',
    );
    expect(firstWatering?.instructions).toContain('mưa lớn 25 mm');
    expect(
      draft.warnings.some((item: string) => item.includes('2026-12-18')),
    ).toBe(true);

    // Draft lives only in Capture; no CarePlan/CareTask before confirm.
    expect(
      await prisma.carePlan.count({ where: { householdId: householdA } }),
    ).toBe(0);
    expect(
      await prisma.careTask.count({
        where: { plan: { householdId: householdA } },
      }),
    ).toBe(0);

    // Regenerating the same request yields identical deterministic payload.
    const second = await startCaptureTurn(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    expect(second.body.drafts[0].payload).toEqual(draft.payload);

    const idempotencyKey = `confirm-care-plan-${uuidv7()}`;
    const confirmRes = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      idempotencyKey,
    );
    expect(confirmRes.statusCode).toBe(201);
    const commit = confirmRes.json();
    expect(commit.createdRefs).toEqual([
      expect.objectContaining({
        entityType: 'CARE_PLAN',
        unitId: unitA,
        templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
        templateVersion: 3,
        supersededPlanId: null,
      }),
    ]);
    const planRef = commit.createdRefs[0];
    expect(planRef.taskIds).toHaveLength(21);

    const plan = await prisma.carePlan.findUniqueOrThrow({
      where: { id: planRef.planId },
      include: { tasks: true },
    });
    expect(plan).toMatchObject({
      householdId: householdA,
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 3,
      status: 'ACTIVE',
    });
    expect(plan.startDate.toISOString().slice(0, 10)).toBe('2026-12-10');
    expect(plan.tasks).toHaveLength(21);
    expect(plan.tasks.every((task) => task.status === 'PENDING')).toBe(true);
    expect(
      plan.tasks
        .filter((task) => task.safetyRequired)
        .map((task) => task.taskType)
        .sort(),
    ).toEqual(['fertilize', 'fertilize', 'harvest']);

    const outboxEvents = await prisma.outboxEvent.findMany({
      where: { householdId: householdA, type: 'care.plan.confirmed' },
    });
    expect(outboxEvents).toHaveLength(1);
    expect(outboxEvents[0]?.aggregateId).toBe(plan.id);

    // Replaying confirm with the same idempotency key returns the same result.
    const replay = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      idempotencyKey,
    );
    expect(replay.statusCode).toBe(201);
    expect(replay.json().commitId).toBe(commit.commitId);
    expect(
      await prisma.carePlan.count({ where: { householdId: householdA } }),
    ).toBe(1);
    expect(
      await prisma.outboxEvent.count({
        where: { householdId: householdA, type: 'care.plan.confirmed' },
      }),
    ).toBe(1);

    const plansRes = await app.inject({
      method: 'GET',
      url: '/api/v1/care/plans',
      headers: headers(),
    });
    expect(plansRes.statusCode).toBe(200);
    expect(plansRes.json().items).toHaveLength(1);
    expect(plansRes.json().items[0]).toMatchObject({
      id: plan.id,
      templateVersion: 3,
      status: 'ACTIVE',
      contextSnapshot: {
        policyVersion: 'care.mvp1.v1',
        weather: { available: true },
      },
    });
    expect(plansRes.json().items[0].tasks).toHaveLength(21);
    expect(plansRes.json().items[0].tasks[0].actions).toMatchObject({
      action: expect.any(String),
      canComplete: expect.any(Boolean),
    });

    // Ownership: another household cannot see the plan.
    const foreignPlan = await app.inject({
      method: 'GET',
      url: `/api/v1/care/plans/${plan.id}`,
      headers: headers(householdB, accountB),
    });
    expect(foreignPlan.statusCode).toBe(404);
    expect(foreignPlan.json()).toMatchObject({ code: 'CARE_PLAN_NOT_FOUND' });
    const foreignList = await app.inject({
      method: 'GET',
      url: '/api/v1/care/plans',
      headers: headers(householdB, accountB),
    });
    expect(foreignList.statusCode).toBe(200);
    expect(foreignList.json().items).toEqual([]);
  });

  it('drops the planting task when PLANTING already exists on day 0 and asks for missing template', async () => {
    const unitRauMuong = await createUnit(
      siteA,
      'CROP_WATER_SPINACH',
      'Rau muống',
      '2026-12-12T00:00:00.000Z',
    );
    await prisma.eventLog.create({
      data: {
        id: uuidv7(),
        householdId: householdA,
        unitId: unitRauMuong,
        siteId: siteA,
        eventType: 'PLANTING',
        occurredAt: new Date('2026-12-12T01:00:00.000Z'),
        timePrecision: 'DAY',
        source: 'MANUAL',
        payload: { note: 'Trồng rau muống' },
        createdBy: accountA,
      },
    });
    const { sessionId, body } = await startCaptureTurn(
      unitRauMuong,
      'Lập kế hoạch chăm sóc cho rau muống',
    );
    expect(body.state).toBe('CONFIRMING');
    const draft = body.drafts[0];
    expect(draft.payload).toMatchObject({
      intent: 'request_care_plan',
      templateId: SEED_CARE_TEMPLATE_IDS.rauMuong,
      templateVersion: 3,
      startDate: '2026-12-12',
      plantingSkipped: true,
    });
    const tasks = draft.payload.tasks as Array<{
      taskType: string;
      dueDate: string;
      safetyRequired: boolean;
    }>;
    expect(tasks[0]?.dueDate).toBe('2026-12-18');
    expect(tasks.some((task) => task.taskType === 'planting')).toBe(false);
    expect(
      tasks.some(
        (task) => task.taskType === 'watering' && task.dueDate === '2026-12-18',
      ),
    ).toBe(true);

    const confirmRes = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      `confirm-rau-muong-${uuidv7()}`,
    );
    expect(confirmRes.statusCode).toBe(201);
    const planId = confirmRes.json().createdRefs[0].planId;
    const stored = await prisma.carePlan.findUniqueOrThrow({
      where: { id: planId },
      include: { tasks: true },
    });
    expect(stored.tasks).toHaveLength(tasks.length);
    expect(stored.tasks.some((task) => task.taskType === 'planting')).toBe(
      false,
    );

    // Species without an APPROVED template stays in Capture clarification.
    const unitMushroom = await createUnit(
      siteA,
      'CROP_STRAW_MUSHROOM',
      'Nấm rơm',
      '2026-12-10T00:00:00.000Z',
    );
    const missing = await startCaptureTurn(
      unitMushroom,
      'Lập kế hoạch chăm sóc cho nấm rơm',
    );
    expect(missing.body.state).toBe('CLARIFYING');
    expect(missing.body.drafts[0].missingRequired).toEqual(['template']);
    expect(missing.body.assistantQuestion).toMatch(
      /chưa có lịch chăm sóc cho nấm rơm/i,
    );
    expect(missing.body.options).toEqual(
      expect.arrayContaining([
        { value: unitA, label: 'Cải ngọt - Luống Hộ A' },
      ]),
    );
    expect(
      missing.body.options.some(
        (option: { value: string }) => option.value === unitMushroom,
      ),
    ).toBe(false);
    expect(
      await prisma.carePlan.count({ where: { unitId: unitMushroom } }),
    ).toBe(0);

    // A free-text reply naming another crop switches the draft unit instead
    // of keeping the old mushroom unit and staying stuck in CLARIFYING.
    const textRetry = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missing.sessionId}/turns`,
      headers: headers(),
      payload: { text: 'cải ngọt' },
    });
    expect(textRetry.statusCode).toBe(201);
    expect(textRetry.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitA,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });
    expect(textRetry.json().drafts[0].payload.tasks).toHaveLength(21);

    // Selecting another unit from the offered options also changes the draft.
    const missingForChip = await startCaptureTurn(
      unitMushroom,
      'Lập kế hoạch chăm sóc cho nấm rơm',
    );
    expect(missingForChip.body.state).toBe('CLARIFYING');
    const chipRetry = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missingForChip.sessionId}/turns`,
      headers: headers(),
      payload: {
        chip: { slot: 'target', value: unitA, label: 'Cải ngọt' },
      },
    });
    expect(chipRetry.statusCode).toBe(201);
    expect(chipRetry.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitA,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });

    // New request text wins over a stale screen unit in buildCaptureDraft.
    const switched = await startCaptureTurn(
      unitMushroom,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    expect(switched.body.state).toBe('CONFIRMING');
    expect(switched.body.drafts[0].payload).toMatchObject({
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
    });
    expect(
      await prisma.carePlan.count({ where: { unitId: unitMushroom } }),
    ).toBe(0);
  });

  it('builds domain-specific livestock and aquaculture plans with appropriate task types', async () => {
    const chickenUnit = await createUnit(
      siteA,
      'LIVESTOCK_CHICKEN',
      'Gà',
      '2026-12-10T00:00:00.000Z',
    );
    const chicken = await startCaptureTurn(
      chickenUnit,
      'Lập kế hoạch chăm sóc cho gà',
    );
    expect(chicken.body.state).toBe('CONFIRMING');
    expect(chicken.body.drafts[0].payload).toMatchObject({
      intent: 'request_care_plan',
      unitId: chickenUnit,
      templateId: SEED_CARE_TEMPLATE_IDS.gaThit,
    });
    const chickenTasks = chicken.body.drafts[0].payload.tasks as Array<{
      taskType: string;
      safetyRequired: boolean;
    }>;
    expect(chickenTasks.map((task) => task.taskType)).toEqual(
      expect.arrayContaining(['feeding', 'vaccination', 'weighing', 'harvest']),
    );
    expect(chickenTasks.some((task) => task.taskType === 'planting')).toBe(
      false,
    );
    expect(
      chickenTasks
        .filter((task) => task.safetyRequired)
        .every((task) => ['harvest', 'vaccination'].includes(task.taskType)),
    ).toBe(true);

    const shrimpUnit = await createUnit(
      siteA,
      'AQUA_SHRIMP',
      'Tôm sú',
      '2026-12-10T00:00:00.000Z',
    );
    const shrimp = await startCaptureTurn(
      shrimpUnit,
      'Lập kế hoạch chăm sóc cho tôm sú',
    );
    expect(shrimp.body.state).toBe('CONFIRMING');
    expect(shrimp.body.drafts[0].payload).toMatchObject({
      intent: 'request_care_plan',
      unitId: shrimpUnit,
      templateId: SEED_CARE_TEMPLATE_IDS.tomSu,
    });
    const shrimpTasks = shrimp.body.drafts[0].payload.tasks as Array<{
      taskType: string;
      safetyRequired: boolean;
    }>;
    expect(shrimpTasks.map((task) => task.taskType)).toEqual(
      expect.arrayContaining(['feeding', 'water_quality_check', 'harvest']),
    );
    expect(shrimpTasks.some((task) => task.taskType === 'planting')).toBe(
      false,
    );
  });

  it('clarifies care template by full option label or chip value with duplicate species', async () => {
    const farmA = await prisma.farm.findFirstOrThrow({
      where: { householdId: householdA },
    });
    const siteA2 = uuidv7();
    await prisma.site.create({
      data: {
        id: siteA2,
        farmId: farmA.id,
        type: 'LUONG',
        name: 'Luống Hộ A 2',
        status: 'ACTIVE',
      },
    });
    const unitCabbage2 = await createUnit(
      siteA2,
      'CROP_CABBAGE_SWEET',
      'Cải ngọt',
      '2026-12-10T00:00:00.000Z',
    );
    const unitMushroom = await createUnit(
      siteA,
      'CROP_STRAW_MUSHROOM',
      'Nấm rơm',
      '2026-12-10T00:00:00.000Z',
    );

    const missing = await startCaptureTurn(
      unitMushroom,
      'Lập kế hoạch chăm sóc cho nấm rơm',
    );
    expect(missing.body.state).toBe('CLARIFYING');
    const options = missing.body.options as Array<{
      value: string;
      label: string;
    }>;
    expect(options).toContainEqual({
      value: unitA,
      label: 'Cải ngọt - Luống Hộ A',
    });
    expect(options).toContainEqual({
      value: unitCabbage2,
      label: 'Cải ngọt - Luống Hộ A 2',
    });
    const optionA = options.find((option) => option.value === unitA);
    if (!optionA) throw new Error('missing unit A option');

    const textPick = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missing.sessionId}/turns`,
      headers: headers(),
      payload: { text: optionA.label },
    });
    expect(textPick.statusCode).toBe(201);
    expect(textPick.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitA,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });

    // Same species on the same site produces an identical label; the option
    // value (unit id) must still select the exact chip target.
    const unitCabbageSameSite = await createUnit(
      siteA,
      'CROP_CABBAGE_SWEET',
      'Cải ngọt',
      '2026-12-10T00:00:00.000Z',
    );
    const missingChip = await startCaptureTurn(
      unitMushroom,
      'Lập kế hoạch chăm sóc cho nấm rơm',
    );
    expect(missingChip.body.state).toBe('CLARIFYING');
    const chipPick = await app.inject({
      method: 'POST',
      url: `/api/v1/capture/sessions/${missingChip.sessionId}/turns`,
      headers: headers(),
      payload: {
        chip: {
          slot: 'template',
          value: unitCabbageSameSite,
          label: 'Cải ngọt - Luống Hộ A',
        },
      },
    });
    expect(chipPick.statusCode).toBe(201);
    expect(chipPick.json()).toMatchObject({
      state: 'CONFIRMING',
      drafts: [
        {
          entityType: 'CARE_PLAN',
          missingRequired: [],
          payload: {
            unitId: unitCabbageSameSite,
            templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
          },
        },
      ],
    });
    expect(chipPick.json().drafts[0].payload.tasks).toHaveLength(21);
  });

  it('rejects confirm when the template is no longer APPROVED', async () => {
    const templateId = uuidv7();
    await prisma.careTemplate.create({
      data: {
        id: templateId,
        code: `test.care.${run}-squash`,
        name: 'Bí ngòi test',
        status: 'APPROVED',
        version: 1,
        scope: {
          speciesIds: ['CROP_SQUASH'],
          speciesLabels: ['bí ngòi'],
          regionCodes: [],
          seasons: [],
        },
        stages: [
          {
            name: 'Chăm sóc',
            tasks: [
              {
                taskType: 'watering',
                offsetDays: 0,
                title: 'Tưới bí ngòi',
                instructions: 'Tưới đều.',
                safetyRequired: false,
              },
              {
                taskType: 'harvest',
                offsetDays: 2,
                title: 'Thu bí ngòi',
                instructions: 'Kiểm tra an toàn trước khi thu.',
                safetyRequired: true,
              },
            ],
          },
        ],
        approvedAt: new Date(),
      },
    });
    const unitSquash = await createUnit(
      siteA,
      'CROP_SQUASH',
      'Bí ngòi',
      '2026-12-18T00:00:00.000Z',
    );
    const { sessionId, body } = await startCaptureTurn(
      unitSquash,
      'Lập kế hoạch chăm sóc cho bí ngòi',
    );
    expect(body.state).toBe('CONFIRMING');
    expect(body.drafts[0].payload.templateId).toBe(templateId);
    expect(body.drafts[0].payload.tasks).toHaveLength(2);
    await prisma.careTemplate.update({
      where: { id: templateId },
      data: { status: 'RETIRED', retiredAt: new Date() },
    });
    const confirmRes = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      `confirm-retired-${uuidv7()}`,
    );
    expect(confirmRes.statusCode).toBe(409);
    expect(confirmRes.json()).toMatchObject({
      code: 'CARE_TEMPLATE_UNAVAILABLE',
      details: {
        templateId,
        currentStatus: 'RETIRED',
      },
    });
    expect(await prisma.carePlan.count({ where: { unitId: unitSquash } })).toBe(
      0,
    );
  });

  it('rejects confirm on template scope mismatch or invalid UUID draft fields', async () => {
    const templateId = uuidv7();
    await prisma.careTemplate.create({
      data: {
        id: templateId,
        code: `test.care.${run}-scope`,
        name: 'Bí ngòi scope test',
        status: 'APPROVED',
        version: 1,
        scope: {
          speciesIds: ['CROP_SQUASH'],
          speciesLabels: ['bí ngòi'],
          regionCodes: [provinceA],
          seasons: [],
        },
        stages: [
          {
            name: 'Chăm sóc',
            tasks: [
              {
                taskType: 'watering',
                offsetDays: 0,
                title: 'Tưới bí ngòi scope',
                instructions: 'Tưới đều.',
                safetyRequired: false,
              },
            ],
          },
        ],
        approvedAt: new Date(),
      },
    });
    const unitSquash = await createUnit(
      siteA,
      'CROP_SQUASH',
      'Bí ngòi',
      '2026-12-18T00:00:00.000Z',
    );
    const { sessionId, body } = await startCaptureTurn(
      unitSquash,
      'Lập kế hoạch chăm sóc cho bí ngòi',
    );
    expect(body.state).toBe('CONFIRMING');
    expect(body.drafts[0].payload.templateId).toBe(templateId);

    await prisma.careTemplate.update({
      where: { id: templateId },
      data: {
        scope: {
          speciesIds: ['CROP_SQUASH'],
          speciesLabels: ['bí ngòi'],
          regionCodes: ['ZZ'],
          seasons: [],
        },
      },
    });
    const scopedConfirm = await confirmCapture(
      sessionId,
      body.draftVersion as number,
      `confirm-scope-${uuidv7()}`,
    );
    expect(scopedConfirm.statusCode).toBe(409);
    expect(scopedConfirm.json()).toMatchObject({
      code: 'CARE_TEMPLATE_SCOPE_MISMATCH',
      details: { templateId, unitId: unitSquash },
    });
    expect(await prisma.carePlan.count({ where: { unitId: unitSquash } })).toBe(
      0,
    );

    const baseDraft = {
      operation: 'CREATE' as const,
      entityType: 'CARE_PLAN' as const,
      fieldProvenance: [],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'AWAITING_CONFIRM' as const,
    };
    await expect(
      prisma.$transaction((tx) =>
        care.commitCaptureDraft(tx, {
          householdId: householdA,
          actorId: accountA,
          captureSessionId: uuidv7(),
          draft: {
            ...baseDraft,
            payload: {
              intent: 'request_care_plan',
              unitId: 'not-a-uuid',
              templateId,
              templateVersion: 1,
            },
          },
        }),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_CARE_PLAN_DRAFT',
      details: { field: 'unitId' },
    });
    await expect(
      prisma.$transaction((tx) =>
        care.commitCaptureDraft(tx, {
          householdId: householdA,
          actorId: accountA,
          captureSessionId: uuidv7(),
          draft: {
            ...baseDraft,
            payload: {
              intent: 'request_care_plan',
              unitId: unitSquash,
              templateId: 'not-a-uuid',
              templateVersion: 1,
            },
          },
        }),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_CARE_PLAN_DRAFT',
      details: { field: 'templateId' },
    });
  });

  it('completes normal tasks idempotently with EventLog, gates safety tasks, skips and reschedules with version', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const tasks = created.plan.tasks as Array<{
      id: string;
      taskType: string;
      status: string;
      safetyRequired: boolean;
      version: number;
    }>;
    const normalTasks = tasks.filter(
      (task) => !task.safetyRequired && task.status === 'PENDING',
    );
    const watering = normalTasks.find((task) => task.taskType === 'watering');
    const check = normalTasks.find((task) => task.taskType === 'check');
    const anotherNormal = normalTasks.filter(
      (task) => task.id !== watering?.id && task.id !== check?.id,
    )[0];
    const safetyTask = tasks.find((task) => task.safetyRequired);
    if (!watering || !check || !anotherNormal || !safetyTask) {
      throw new Error('missing seeded plan tasks');
    }

    const initialEvents = await prisma.eventLog.count({
      where: { householdId: householdA },
    });
    const key = `complete-task-${uuidv7()}`;
    const completeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: key },
    });
    expect(completeRes.statusCode).toBe(200);
    const completed = completeRes.json();
    expect(completed).toMatchObject({
      replayed: false,
      task: {
        id: watering.id,
        status: 'DONE',
        completedEventId: expect.any(String),
      },
      event: {
        eventId: expect.any(String),
        eventType: 'WATERING',
        unitId: unitA,
      },
    });
    expect(completed.task.completedEventId).toBe(completed.event.id);
    const events = await prisma.eventLog.findMany({
      where: { householdId: householdA },
    });
    expect(events).toHaveLength(initialEvents + 1);
    const loggedEvent = events.find((event) => event.id === completed.event.id);
    expect(loggedEvent).toMatchObject({
      unitId: unitA,
      siteId: siteA,
      eventType: 'WATERING',
      source: 'MANUAL',
      createdBy: accountA,
    });
    expect(loggedEvent?.payload).toMatchObject({
      careTaskId: watering.id,
      taskId: watering.id,
      planId: created.planId,
      taskType: 'watering',
    });

    // Retry with the same key returns the original result and does not duplicate.
    const replay = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: key },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      replayed: true,
      event: { id: completed.event.id },
    });
    expect(
      await prisma.eventLog.count({ where: { householdId: householdA } }),
    ).toBe(initialEvents + 1);

    // Same key on another task is rejected; different key on DONE is rejected.
    const reusedKey = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: key },
    });
    expect(reusedKey.statusCode).toBe(409);
    expect(reusedKey.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    const otherKeyDone = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `another-${uuidv7()}` },
    });
    expect(otherKeyDone.statusCode).toBe(409);
    expect(otherKeyDone.json()).toMatchObject({
      code: 'CARE_TASK_ALREADY_COMPLETED',
    });

    // Safety-required task cannot be completed through the generic endpoint.
    const eventsBeforeSafety = await prisma.eventLog.count({
      where: { householdId: householdA },
    });
    const safetyRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${safetyTask.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `safety-${uuidv7()}` },
    });
    expect(safetyRes.statusCode).toBe(409);
    expect(safetyRes.json()).toMatchObject({
      code: 'CARE_TASK_SAFETY_REQUIRED',
      details: {
        taskId: safetyTask.id,
        action: 'OPEN_SAFETY_FLOW',
        intent: 'record_input_application',
        safetyRequired: true,
      },
    });
    const safetyAfter = await prisma.careTask.findUniqueOrThrow({
      where: { id: safetyTask.id },
    });
    expect(safetyAfter.status).toBe('PENDING');
    expect(
      await prisma.eventLog.count({ where: { householdId: householdA } }),
    ).toBe(eventsBeforeSafety);

    // Skip keeps prior events and stores the reason; replaying with the same key is idempotent.
    const skipKey = `skip-task-${uuidv7()}`;
    const skipRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: {
        reason: 'Trời mưa nên chưa kiểm tra',
        idempotencyKey: skipKey,
      },
    });
    expect(skipRes.statusCode).toBe(200);
    expect(skipRes.json()).toMatchObject({
      id: check.id,
      status: 'SKIPPED',
      skippedReason: 'Trời mưa nên chưa kiểm tra',
      actions: { action: 'NONE', canComplete: false },
    });
    const skipReplay = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: { idempotencyKey: skipKey },
    });
    expect(skipReplay.statusCode).toBe(200);
    expect(skipReplay.json()).toMatchObject({
      id: check.id,
      status: 'SKIPPED',
      skippedReason: 'Trời mưa nên chưa kiểm tra',
      version: check.version + 1,
    });
    const skipOtherKey = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: { idempotencyKey: `skip-other-${uuidv7()}` },
    });
    expect(skipOtherKey.statusCode).toBe(409);
    expect(skipOtherKey.json()).toMatchObject({
      code: 'CARE_TASK_ALREADY_SKIPPED',
    });
    const skipAgain = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/skip`,
      headers: headers(),
      payload: {},
    });
    expect(skipAgain.statusCode).toBe(200);
    expect(skipAgain.json().status).toBe('SKIPPED');
    expect(
      await prisma.eventLog.count({ where: { householdId: householdA } }),
    ).toBe(initialEvents + 1);
    const completeSkipped = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${check.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `skipped-${uuidv7()}` },
    });
    expect(completeSkipped.statusCode).toBe(409);
    expect(completeSkipped.json()).toMatchObject({
      code: 'CARE_TASK_NOT_COMPLETABLE',
    });

    // Reschedule requires the current version; replaying the same target returns 200 without bumping version.
    const rescheduleKey = `reschedule-task-${uuidv7()}`;
    const rescheduleRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-22',
        dueTime: '08:00',
        expectedVersion: anotherNormal.version,
        idempotencyKey: rescheduleKey,
      },
    });
    expect(rescheduleRes.statusCode).toBe(200);
    expect(rescheduleRes.json()).toMatchObject({
      id: anotherNormal.id,
      dueDate: '2026-12-22',
      dueTime: '08:00',
      status: 'PENDING',
      version: anotherNormal.version + 1,
    });
    const rescheduleReplay = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-22',
        dueTime: '08:00',
        expectedVersion: anotherNormal.version,
        idempotencyKey: rescheduleKey,
      },
    });
    expect(rescheduleReplay.statusCode).toBe(200);
    expect(rescheduleReplay.json()).toMatchObject({
      id: anotherNormal.id,
      dueDate: '2026-12-22',
      dueTime: '08:00',
      status: 'PENDING',
      version: anotherNormal.version + 1,
    });
    const stale = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-23',
        expectedVersion: anotherNormal.version,
      },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({
      code: 'CARE_TASK_VERSION_CONFLICT',
      details: { currentVersion: anotherNormal.version + 1 },
    });
    const invalidDate = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-02-30',
        expectedVersion: anotherNormal.version + 1,
      },
    });
    expect(invalidDate.statusCode).toBe(400);
    expect(invalidDate.json()).toMatchObject({ code: 'INVALID_DUE_DATE' });
    const rescheduleDone = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${watering.id}/reschedule`,
      headers: headers(),
      payload: {
        dueDate: '2026-12-23',
        expectedVersion: watering.version,
      },
    });
    expect(rescheduleDone.statusCode).toBe(409);
    expect(rescheduleDone.json()).toMatchObject({
      code: 'CARE_TASK_NOT_RESCHEDULABLE',
    });

    // Ownership: household B cannot mutate household A tasks.
    for (const [path, payload] of [
      [
        `/api/v1/care/tasks/${anotherNormal.id}/complete`,
        { idempotencyKey: `foreign-${uuidv7()}` },
      ],
      [`/api/v1/care/tasks/${anotherNormal.id}/skip`, { reason: 'x' }],
      [
        `/api/v1/care/tasks/${anotherNormal.id}/reschedule`,
        { dueDate: '2026-12-24', expectedVersion: anotherNormal.version + 1 },
      ],
    ] as const) {
      const response = await app.inject({
        method: 'POST',
        url: path,
        headers: headers(householdB, accountB),
        payload,
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toMatchObject({ code: 'CARE_TASK_NOT_FOUND' });
    }
  });

  it('guards concurrent skip/complete races without overwriting final task state', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const candidates = await prisma.careTask.findMany({
      where: {
        planId: created.planId,
        status: 'PENDING',
        safetyRequired: false,
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    });
    const raceTask = candidates[0];
    const doubleSkipTask = candidates[1];
    if (!raceTask || !doubleSkipTask) {
      throw new Error('missing normal tasks');
    }

    const [skipRes, completeRes] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${raceTask.id}/skip`,
        headers: headers(),
        payload: { reason: 'skip racer' },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${raceTask.id}/complete`,
        headers: headers(),
        payload: { idempotencyKey: `race-complete-${uuidv7()}` },
      }),
    ]);
    expect([skipRes.statusCode, completeRes.statusCode].sort()).toEqual([
      200, 409,
    ]);
    const racedTask = await prisma.careTask.findUniqueOrThrow({
      where: { id: raceTask.id },
    });
    expect(racedTask.version).toBe(raceTask.version + 1);
    if (racedTask.status === 'DONE') {
      expect(completeRes.statusCode).toBe(200);
      expect(skipRes.statusCode).toBe(409);
      expect(
        await prisma.eventLog.count({
          where: { householdId: householdA, unitId: unitA },
        }),
      ).toBe(1);
    } else {
      expect(racedTask.status).toBe('SKIPPED');
      expect(skipRes.statusCode).toBe(200);
      expect(completeRes.statusCode).toBe(409);
      expect(
        await prisma.eventLog.count({
          where: { householdId: householdA, unitId: unitA },
        }),
      ).toBe(0);
    }

    const [skipA, skipB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${doubleSkipTask.id}/skip`,
        headers: headers(),
        payload: { reason: 'skip A' },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/care/tasks/${doubleSkipTask.id}/skip`,
        headers: headers(),
        payload: { reason: 'skip B' },
      }),
    ]);
    expect(skipA.statusCode).toBe(200);
    expect(skipB.statusCode).toBe(200);
    expect(skipA.json().status).toBe('SKIPPED');
    expect(skipB.json().status).toBe('SKIPPED');
    const skippedOnce = await prisma.careTask.findUniqueOrThrow({
      where: { id: doubleSkipTask.id },
    });
    expect(skippedOnce.status).toBe('SKIPPED');
    expect(skippedOnce.version).toBe(doubleSkipTask.version + 1);
    expect(['skip A', 'skip B']).toContain(skippedOnce.skippedReason);
  });

  it('supersedes the previous ACTIVE plan and cancels its pending tasks on re-confirm', async () => {
    const first = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdA,
      accountA,
      'care-confirm-first',
    );
    const oldTask = (
      first.plan.tasks as Array<{ id: string; status: string }>
    )[0];
    if (!oldTask) throw new Error('missing task');
    const second = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdA,
      accountA,
      'care-confirm-second',
    );
    expect(second.planId).not.toBe(first.planId);
    const plans = await prisma.carePlan.findMany({
      where: { unitId: unitA },
      include: { tasks: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(plans).toHaveLength(2);
    const oldPlan = plans.find((plan) => plan.id === first.planId);
    const newPlan = plans.find((plan) => plan.id === second.planId);
    expect(oldPlan?.status).toBe('SUPERSEDED');
    expect(newPlan?.status).toBe('ACTIVE');
    expect(oldPlan?.tasks.every((task) => task.status === 'CANCELLED')).toBe(
      true,
    );
    expect(plans.filter((plan) => plan.status === 'ACTIVE')).toHaveLength(1);

    const oldComplete = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${oldTask.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `old-plan-${uuidv7()}` },
    });
    expect(oldComplete.statusCode).toBe(409);
    expect(oldComplete.json()).toMatchObject({
      code: 'CARE_TASK_NOT_COMPLETABLE',
    });
    const oldSkip = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${oldTask.id}/skip`,
      headers: headers(),
      payload: {},
    });
    expect(oldSkip.statusCode).toBe(409);
    expect(oldSkip.json()).toMatchObject({ code: 'CARE_PLAN_CLOSED' });
    const oldReschedule = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${oldTask.id}/reschedule`,
      headers: headers(),
      payload: { dueDate: '2026-12-30', expectedVersion: 1 },
    });
    expect(oldReschedule.statusCode).toBe(409);
    expect(oldReschedule.json()).toMatchObject({ code: 'CARE_PLAN_CLOSED' });
  });
});
