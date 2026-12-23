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
  careAdapter,
  cleanupCareIntegration,
  communeA,
  createCarePlan,
  dispatcher,
  extractionCalls,
  headers,
  householdA,
  householdB,
  integrationDbAvailable,
  notifications,
  outbox,
  prisma,
  provinceA,
  resetCareIntegration,
  run,
  scheduler,
  setFakeNow,
  setupCareIntegration,
  siteA,
  teardownCareIntegration,
  unitA,
  unitB,
} from '../../../../../test/care-planning-harness.js';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import { SEED_CARE_TEMPLATE_IDS } from '../../domain/care-template-seed.js';

const describeDb = integrationDbAvailable ? describe : describe.skip;

describeDb('CarePlanning reminders and plan context integration', () => {
  beforeAll(setupCareIntegration);
  afterAll(teardownCareIntegration);
  beforeEach(resetCareIntegration);
  afterEach(cleanupCareIntegration);

  it('groups tasks into today/tomorrow/overdue using Vietnam business dates and enforces ownership', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const tasks = created.plan.tasks as Array<{
      id: string;
      taskType: string;
      safetyRequired: boolean;
    }>;
    const normal = tasks.filter((task) => !task.safetyRequired);
    const safety = tasks.find((task) => task.safetyRequired);
    const [overdueTask, todayTask, tomorrowTask] = normal;
    if (!overdueTask || !todayTask || !tomorrowTask || !safety) {
      throw new Error('missing tasks');
    }
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z'), expiresOn: null },
    });
    await prisma.careTask.update({
      where: { id: overdueTask.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: todayTask.id },
      data: { dueDate: new Date('2026-12-19T00:00:00.000Z'), dueTime: '07:00' },
    });
    await prisma.careTask.update({
      where: { id: safety.id },
      data: { dueDate: new Date('2026-12-19T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: tomorrowTask.id },
      data: { dueDate: new Date('2026-12-20T00:00:00.000Z') },
    });

    // 2026-12-18T18:00Z is already 2026-12-19 01:00 in Vietnam.
    setFakeNow(new Date('2026-12-18T18:00:00.000Z'));
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/care/today',
      headers: headers(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      timezone: 'Asia/Ho_Chi_Minh',
      date: '2026-12-19',
    });
    expect(body.overdue.map((task: { id: string }) => task.id)).toEqual([
      overdueTask.id,
    ]);
    expect(body.today.map((task: { id: string }) => task.id).sort()).toEqual(
      [todayTask.id, safety.id].sort(),
    );
    expect(body.tomorrow.map((task: { id: string }) => task.id)).toEqual([
      tomorrowTask.id,
    ]);
    const todaySafety = body.today.find(
      (task: { id: string }) => task.id === safety.id,
    );
    expect(todaySafety).toMatchObject({
      safetyRequired: true,
      actions: {
        action: 'SAFETY_FLOW',
        canComplete: false,
        safetyFlowRequired: true,
        safetyFlowIntent: 'record_input_application',
      },
      unit: { id: unitA, speciesLabel: 'Cải ngọt', siteId: siteA },
      plan: { id: created.planId, status: 'ACTIVE', templateVersion: 3 },
    });
    const todayNormal = body.today.find(
      (task: { id: string }) => task.id === todayTask.id,
    );
    expect(todayNormal).toMatchObject({
      dueDate: '2026-12-19',
      dueTime: '07:00',
      actions: { action: 'COMPLETE', canComplete: true },
    });

    // Completing today's task removes it from today's list.
    const completeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/care/tasks/${todayTask.id}/complete`,
      headers: headers(),
      payload: { idempotencyKey: `today-complete-${uuidv7()}` },
    });
    expect(completeRes.statusCode).toBe(200);
    const afterComplete = await app.inject({
      method: 'GET',
      url: '/api/v1/care/today',
      headers: headers(),
    });
    expect(
      afterComplete.json().today.map((task: { id: string }) => task.id),
    ).not.toContain(todayTask.id);

    // Empty household has a structured empty response.
    const empty = await app.inject({
      method: 'GET',
      url: '/api/v1/care/today',
      headers: headers(householdB, accountB),
    });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({
      timezone: 'Asia/Ho_Chi_Minh',
      date: '2026-12-19',
      today: [],
      tomorrow: [],
      overdue: [],
    });
  });

  it('still announces new work behind hundreds of overdue tasks nobody closed', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    await prisma.careTask.deleteMany({ where: { planId: created.planId } });
    const task = {
      planId: created.planId,
      unitId: unitA,
      title: 'Tưới nước',
      taskType: 'watering',
    };
    await prisma.careTask.createMany({
      data: Array.from({ length: 500 }, () => ({
        ...task,
        id: uuidv7(),
        dueDate: new Date('2026-12-10T00:00:00.000Z'),
      })),
    });
    await scheduler.tick();

    const fresh = uuidv7();
    await prisma.careTask.create({
      data: {
        ...task,
        id: fresh,
        dueDate: new Date('2026-12-18T00:00:00.000Z'),
      },
    });
    await scheduler.tick();
    expect(
      await prisma.outboxEvent.count({
        where: { aggregateId: `${fresh}:2026-12-18:due` },
      }),
    ).toBe(1);
  }, 30_000);

  it('scheduler emits VN-date reminders once via outbox, honors preferences/quiet hours and dedupes notifications', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdA,
      accountA,
      'care-confirm-scheduler',
    );
    const allTasks = await prisma.careTask.findMany({
      where: { planId: created.planId },
      orderBy: { createdAt: 'asc' },
    });
    const normal = allTasks.filter((task) => !task.safetyRequired);
    const safety = allTasks.find((task) => task.safetyRequired);
    const [dueTask, overdueTask, futureTask] = normal;
    if (!dueTask || !overdueTask || !futureTask || !safety) {
      throw new Error('missing tasks');
    }
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z'), expiresOn: null },
    });
    await prisma.careTask.update({
      where: { id: dueTask.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: overdueTask.id },
      data: { dueDate: new Date('2026-12-17T00:00:00.000Z') },
    });
    await prisma.careTask.update({
      where: { id: safety.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z'), dueTime: '17:00' },
    });

    // It is 10:00: work set for 17:00 is not announced in the morning.
    expect(await scheduler.tick()).toMatchObject({ emitted: 2, skipped: 1 });
    await prisma.outboxEvent.deleteMany({
      where: {
        householdId: householdA,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
    });
    await prisma.careTask.update({
      where: { id: overdueTask.id },
      data: { status: 'PENDING' },
    });
    await prisma.careTask.update({
      where: { id: safety.id },
      data: { dueTime: '09:00' },
    });

    const firstTick = await scheduler.tick();
    expect(firstTick).toEqual({
      scanned: 3,
      markedOverdue: 1,
      emitted: 3,
      skipped: 0,
    });
    const overdueStored = await prisma.careTask.findUniqueOrThrow({
      where: { id: overdueTask.id },
    });
    expect(overdueStored.status).toBe('OVERDUE');
    const dueOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdA,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(dueOutbox).toHaveLength(3);
    expect(
      dueOutbox.filter((event) => event.type === 'care.task.due'),
    ).toHaveLength(2);
    expect(
      dueOutbox.filter((event) => event.type === 'care.task.overdue'),
    ).toHaveLength(1);

    const secondTick = await scheduler.tick();
    expect(secondTick).toEqual({
      scanned: 3,
      markedOverdue: 0,
      emitted: 0,
      skipped: 3,
    });
    expect(
      await prisma.outboxEvent.count({
        where: {
          householdId: householdA,
          type: { in: ['care.task.due', 'care.task.overdue'] },
        },
      }),
    ).toBe(3);

    await dispatcher.processBatch();
    const received = await prisma.notification.findMany({
      where: {
        householdId: householdA,
        category: { in: ['CARE_REMINDER', 'SAFETY_ALERT'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(received).toHaveLength(3);
    const categories = received.map((item) => item.category).sort();
    expect(categories).toEqual([
      'CARE_REMINDER',
      'CARE_REMINDER',
      'SAFETY_ALERT',
    ]);
    const normalNotifications = received.filter(
      (item) => item.category === 'CARE_REMINDER',
    );
    expect(
      normalNotifications.every((item) => item.priority === 'NORMAL'),
    ).toBe(true);
    expect(
      normalNotifications.every((item) =>
        item.sourceEventId.startsWith('care.task:'),
      ),
    ).toBe(true);
    expect(
      normalNotifications.some(
        (item) =>
          item.sourceEventId.includes(dueTask.id) &&
          item.sourceEventId.endsWith(':2026-12-18:due'),
      ),
    ).toBe(true);
    expect(
      normalNotifications.some((item) => item.title.includes('quá hạn')),
    ).toBe(true);
    expect(
      normalNotifications.every(
        (item) =>
          typeof (item.payloadRefs as Record<string, unknown>).careTaskId ===
          'string',
      ),
    ).toBe(true);
    expect(
      received.some((item) => item.sourceEventId.includes(futureTask.id)),
    ).toBe(false);
    const safetyNotification = received.find(
      (item) => item.category === 'SAFETY_ALERT',
    );
    expect(safetyNotification).toMatchObject({
      priority: 'HIGH',
      sourceEventId: `care.task:${safety.id}:2026-12-18:due`,
      payloadRefs: {
        taskId: safety.id,
        careTaskId: safety.id,
        action: 'SAFETY_FLOW',
        intent: 'record_input_application',
      },
    });
    expect(safetyNotification?.body).toContain('an toàn');

    // Re-dispatching the same source event (new outbox aggregateId) is deduped.
    await prisma.$transaction((tx) =>
      outbox.add(tx, {
        type: 'care.task.due',
        aggregateId: `${dueTask.id}:2026-12-18:duplicate`,
        householdId: householdA,
        payload: {
          taskId: dueTask.id,
          planId: created.planId,
          unitId: unitA,
          title: dueTask.title,
          taskType: dueTask.taskType,
          dueDate: '2026-12-18',
          dueTime: dueTask.dueTime,
          safetyRequired: false,
        },
      }),
    );
    await dispatcher.processBatch();
    expect(
      await prisma.notification.count({
        where: {
          householdId: householdA,
          category: { in: ['CARE_REMINDER', 'SAFETY_ALERT'] },
        },
      }),
    ).toBe(3);

    // Explicit safety.alert.raised events also dedupe and rank urgent.
    for (const suffix of ['first', 'second']) {
      await prisma.$transaction((tx) =>
        outbox.add(tx, {
          type: 'safety.alert.raised',
          aggregateId: `safety-alert-${run}-${suffix}`,
          householdId: householdA,
          payload: {
            alertId: `safety-alert-${run}`,
            title: 'Cảnh báo cách ly',
            message: 'Cần kiểm tra thời gian cách ly trước khi thu hoạch.',
            severity: 'SEVERE',
            unitId: unitA,
          },
        }),
      );
    }
    await dispatcher.processBatch();
    const safetyAlerts = await prisma.notification.findMany({
      where: {
        householdId: householdA,
        category: 'SAFETY_ALERT',
        sourceEventId: `safety:safety-alert-${run}`,
      },
    });
    expect(safetyAlerts).toHaveLength(1);
    expect(safetyAlerts[0]).toMatchObject({
      priority: 'URGENT',
      title: 'Cảnh báo cách ly',
    });

    // Household B: reminder preference off and quiet hours suppress reminders.
    const planB = await createCarePlan(
      unitB,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdB,
      accountB,
      'care-confirm-b',
    );
    const tasksB = await prisma.careTask.findMany({
      where: { planId: planB.planId },
      orderBy: { createdAt: 'asc' },
    });
    const dueB = tasksB.find((task) => !task.safetyRequired);
    if (!dueB) throw new Error('missing task B');
    await prisma.careTask.updateMany({
      where: { planId: planB.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z'), expiresOn: null },
    });
    await prisma.careTask.update({
      where: { id: dueB.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.household.update({
      where: { id: householdB },
      data: { reminderEnabled: false },
    });
    const disabledTick = await scheduler.tick();
    expect(disabledTick.emitted).toBe(0);
    expect(
      await prisma.outboxEvent.count({
        where: {
          householdId: householdB,
          type: { in: ['care.task.due', 'care.task.overdue'] },
        },
      }),
    ).toBe(0);
    expect(
      await notifications.createForHousehold({
        householdId: householdB,
        category: 'CARE_REMINDER',
        sourceEventId: `direct-reminder-${run}`,
        title: 'Nhắc việc',
        body: 'Nội dung nhắc việc',
        payloadRefs: {},
      }),
    ).toBeNull();

    await prisma.household.update({
      where: { id: householdB },
      data: {
        reminderEnabled: true,
        quietHoursStart: '09:00',
        quietHoursEnd: '11:00',
      },
    });
    // 2026-12-18T03:00Z = 10:00 VN -> inside quiet hours.
    const quietTick = await scheduler.tick();
    expect(quietTick.emitted).toBe(0);
    // 2026-12-18T05:00Z = 12:00 VN -> outside quiet hours.
    setFakeNow(new Date('2026-12-18T05:00:00.000Z'));
    const activeTick = await scheduler.tick();
    expect(activeTick.emitted).toBe(1);
    await dispatcher.processBatch();
    const bNotifications = await prisma.notification.findMany({
      where: { householdId: householdB, category: 'CARE_REMINDER' },
    });
    expect(bNotifications).toHaveLength(1);
    expect(bNotifications[0]).toMatchObject({
      category: 'CARE_REMINDER',
      sourceEventId: `care.task:${dueB.id}:2026-12-18:due`,
    });
    // Safety alerts still bypass the reminder preference.
    const safetyDirect = await notifications.createForHousehold({
      householdId: householdB,
      category: 'SAFETY_ALERT',
      sourceEventId: `safety:direct-${run}`,
      title: 'Cảnh báo an toàn trực tiếp',
      body: 'Nội dung cảnh báo an toàn.',
      payloadRefs: { alertId: `direct-${run}` },
    });
    expect(safetyDirect).toMatchObject({
      category: 'SAFETY_ALERT',
      priority: 'HIGH',
    });
  });

  it('lets the next turn replace routine work nobody ticked', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    setFakeNow(new Date('2026-12-19T03:00:00.000Z'));
    await scheduler.tick();
    const waterings = await prisma.careTask.findMany({
      where: { planId: created.planId, title: 'Tưới nước' },
      orderBy: { dueDate: 'asc' },
      take: 2,
    });
    expect(waterings).toMatchObject([
      { status: 'SKIPPED', skippedReason: 'Đã đến lượt sau' },
      { status: 'PENDING' },
    ]);
  });

  it('emits care.task.overdue after an earlier care.task.due reminder', async () => {
    const created = await createCarePlan(
      unitA,
      'Lập kế hoạch chăm sóc cho cải ngọt',
    );
    const tasks = await prisma.careTask.findMany({
      where: { planId: created.planId },
      orderBy: { createdAt: 'asc' },
    });
    const target = tasks.find(
      (task) => !task.safetyRequired && !task.expiresOn,
    );
    if (!target) throw new Error('missing normal task');
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z'), expiresOn: null },
    });
    await prisma.careTask.update({
      where: { id: target.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });

    const first = await scheduler.tick();
    expect(first).toEqual({
      scanned: 1,
      markedOverdue: 0,
      emitted: 1,
      skipped: 0,
    });
    let reminderOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdA,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(reminderOutbox.map((event) => event.type)).toEqual([
      'care.task.due',
    ]);

    setFakeNow(new Date('2026-12-19T03:00:00.000Z')); // next VN day, 10:00
    const second = await scheduler.tick();
    expect(second).toEqual({
      scanned: 1,
      markedOverdue: 1,
      emitted: 1,
      skipped: 0,
    });
    reminderOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdA,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(reminderOutbox.map((event) => event.type)).toEqual([
      'care.task.due',
      'care.task.overdue',
    ]);
    expect(reminderOutbox[1]?.payload).toMatchObject({
      taskId: target.id,
      dueDate: '2026-12-18',
      status: 'OVERDUE',
    });
    const third = await scheduler.tick();
    expect(third.emitted).toBe(0);

    await dispatcher.processBatch();
    const notes = await prisma.notification.findMany({
      where: { householdId: householdA, category: 'CARE_REMINDER' },
    });
    expect(notes).toHaveLength(2);
    expect(notes.map((note) => note.sourceEventId).sort()).toEqual(
      [
        `care.task:${target.id}:2026-12-18:due`,
        `care.task:${target.id}:2026-12-18:overdue`,
      ].sort(),
    );
  });

  it('emits safety-required reminders despite disabled preferences and quiet hours', async () => {
    const created = await createCarePlan(
      unitB,
      'Lập kế hoạch chăm sóc cho cải ngọt',
      householdB,
      accountB,
      'care-confirm-safety',
    );
    const tasks = await prisma.careTask.findMany({
      where: { planId: created.planId },
      orderBy: { createdAt: 'asc' },
    });
    const safetyTasks = tasks.filter((task) => task.safetyRequired);
    const normal = tasks.find((task) => !task.safetyRequired);
    const [safety0, safety1, safety2] = safetyTasks;
    if (!safety0 || !safety1 || !safety2 || !normal) {
      throw new Error('missing safety/normal tasks');
    }
    await prisma.careTask.updateMany({
      where: { planId: created.planId },
      data: { dueDate: new Date('2027-02-01T00:00:00.000Z'), expiresOn: null },
    });
    await prisma.careTask.update({
      where: { id: normal.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.careTask.updateMany({
      where: { id: { in: [safety0.id, safety1.id] } },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.household.update({
      where: { id: householdB },
      data: { reminderEnabled: false },
    });
    const disabledTick = await scheduler.tick();
    expect(disabledTick).toMatchObject({ scanned: 3, emitted: 2, skipped: 1 });

    await prisma.careTask.update({
      where: { id: safety2.id },
      data: { dueDate: new Date('2026-12-18T00:00:00.000Z') },
    });
    await prisma.household.update({
      where: { id: householdB },
      data: {
        reminderEnabled: true,
        quietHoursStart: '09:00',
        quietHoursEnd: '11:00',
      },
    });
    // 2026-12-18T03:30Z = 10:30 VN, inside quiet hours.
    setFakeNow(new Date('2026-12-18T03:30:00.000Z'));
    const quietTick = await scheduler.tick();
    expect(quietTick.emitted).toBe(1);

    const reminderOutbox = await prisma.outboxEvent.findMany({
      where: {
        householdId: householdB,
        type: { in: ['care.task.due', 'care.task.overdue'] },
      },
    });
    expect(reminderOutbox).toHaveLength(3);
    const taskIds = reminderOutbox.map((event) => {
      const payload = event.payload;
      return typeof payload === 'object' &&
        payload !== null &&
        'taskId' in payload &&
        typeof payload.taskId === 'string'
        ? payload.taskId
        : undefined;
    });
    expect(taskIds.sort()).toEqual([safety0.id, safety1.id, safety2.id].sort());
    expect(taskIds).not.toContain(normal.id);

    await dispatcher.processBatch();
    const safetyNotes = await prisma.notification.findMany({
      where: { householdId: householdB, category: 'SAFETY_ALERT' },
    });
    expect(safetyNotes).toHaveLength(3);
    expect(safetyNotes.every((note) => note.priority === 'HIGH')).toBe(true);
    expect(safetyNotes.map((note) => note.sourceEventId).sort()).toEqual(
      [safety0.id, safety1.id, safety2.id]
        .map((id) => `care.task:${id}:2026-12-18:due`)
        .sort(),
    );
  });

  it('proposePlan and getActivePlanContext expose active plan context for the assistant adapter', async () => {
    const proposal = await care.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho cải ngọt',
      unitId: unitA,
    });
    expect(proposal.available).toBe(true);
    if (!proposal.available) throw new Error('expected plan proposal');
    expect(proposal.proposal.tasks).toHaveLength(21);
    expect(proposal.proposal.templateRef).toEqual({
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      version: 3,
    });
    expect(proposal.draft.drafts[0]?.entityType).toBe('CARE_PLAN');
    expect(extractionCalls).toEqual([]);

    const before = await care.getActivePlanContext(householdA, [unitA]);
    expect(before).toMatchObject({
      available: true,
      activePlan: null,
      upcomingTasks: [],
    });
    const missing = await care.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho ớt',
    });
    expect(missing).toMatchObject({
      available: true,
      proposal: { tasks: [] },
      draft: {
        drafts: [
          {
            entityType: 'CARE_PLAN',
            missingRequired: ['target'],
          },
        ],
      },
    });

    // The real adapter (#25 CarePlanningPort) maps the service result and
    // exposes partial drafts so the assistant can open a CLARIFY capture.
    const adapterContext: ContextSnapshot = {
      version: 'context.v1',
      builtAt: new Date().toISOString(),
      household: {
        householdId: householdA,
        provinceCode: provinceA,
        communeCode: communeA,
      },
      farm: null,
      sites: [],
      units: [],
      events: [],
      carePlan: {
        available: true,
        policyVersion: 'care.mvp1.v1',
        activePlan: null,
        upcomingTasks: [],
      },
      weather: { available: false, alerts: [] },
      safety: {
        available: true,
        policyVersion: 'safety.test.v1',
        windows: [],
        latestCheck: null,
      },
      refs: [],
      limits: {
        maxSites: 20,
        maxUnits: 20,
        maxEventsPerUnit: 5,
        maxEventsTotal: 20,
        eventWindowDays: 30,
        maxWeatherAlerts: 5,
        maxChars: 12_000,
        maxEstimatedTokens: 3_000,
        charsPerToken: 4,
        truncated: false,
      },
      size: { chars: 0, estimatedTokens: 0, truncated: false },
    };
    const adapterProposal = await careAdapter.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho ớt',
      context: adapterContext,
    });
    expect(adapterProposal.available).toBe(true);
    if (!adapterProposal.available) {
      throw new Error('expected adapter proposal');
    }
    expect(adapterProposal.proposal?.tasks).toHaveLength(0);
    expect(adapterProposal.proposal?.summary).toContain('cây hay con nào');
    expect(adapterProposal.draft?.drafts[0]?.entityType).toBe('CARE_PLAN');
    expect(adapterProposal.draft?.drafts[0]?.missingRequired).toContain(
      'target',
    );

    const adapterWithPlan = await careAdapter.proposePlan({
      householdId: householdA,
      text: 'Lập kế hoạch chăm sóc cho cải ngọt',
      context: adapterContext,
    });
    expect(adapterWithPlan.available).toBe(true);
    expect(adapterWithPlan.proposal?.tasks).toHaveLength(21);
    expect(adapterWithPlan.proposal?.templateRef).toEqual({
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      version: 3,
    });
    expect(adapterWithPlan.draft?.drafts[0]?.entityType).toBe('CARE_PLAN');
    const adapterBeforePlan = await careAdapter.getActivePlanContext(
      householdA,
      [unitA],
    );
    expect(adapterBeforePlan).toMatchObject({
      available: true,
      activePlan: null,
      upcomingTasks: [],
    });

    await createCarePlan(unitA, 'Lập kế hoạch chăm sóc cho cải ngọt');
    const context = await care.getActivePlanContext(householdA, [unitA]);
    expect(context.available).toBe(true);
    expect(context.activePlan).toMatchObject({
      unitId: unitA,
      templateId: SEED_CARE_TEMPLATE_IDS.rauCai,
      templateVersion: 3,
      status: 'ACTIVE',
    });
    // Every task of the next two weeks, then the next turn of each later one.
    expect(context.upcomingTasks).toHaveLength(18);
    expect(context.upcomingTasks[0]).toMatchObject({
      unitId: unitA,
      status: 'PENDING',
      dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    const adapterActive = await careAdapter.getActivePlanContext(householdA, [
      unitA,
    ]);
    expect(adapterActive).toMatchObject({
      available: true,
      activePlan: { unitId: unitA, status: 'ACTIVE' },
    });
    expect(adapterActive.upcomingTasks).toHaveLength(18);
  });
});
