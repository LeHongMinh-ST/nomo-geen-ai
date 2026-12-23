import { Inject, Injectable, Optional } from '@nestjs/common';
import type {
  CarePlan,
  CareTask,
  CareTemplate,
  OutputType,
  Prisma,
  ProductionUnit,
  Site,
} from '@prisma/client';
import { isUUID } from 'class-validator';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { displayDate } from '../../../shared/text/display-date.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import { assertPlannedStartDate } from '../../../shared/time/planned-start-date.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  isValidDateString,
  isValidTimeString,
  toVietnamDateString,
  utcDateToDateString,
  VIETNAM_TIMEZONE,
} from '../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import { alertAppliesToLocation } from '../../weather/domain/weather.js';
import { evaluateWeatherImpact } from '../../weather/domain/weather-impact.js';
import {
  CARE_POLICY_VERSION,
  type CareForecastDay,
  careTaskActions,
  careTemplateMatches,
  eventTypeForCareTask,
  gardenNoteOf,
  generateCareTasksForTemplate,
  isBasicCareTemplate,
  isPreHarvestCareTaskType,
  parseCareTemplate,
} from '../domain/care-planning.js';
import { suggestCareTaskAdjustments } from '../domain/care-weather-adjustments.js';
import { daysBetweenDateStrings, growthOf } from '../domain/growth-stage.js';
import { parseDailyForecast } from './care-forecast.js';
import { CareReminderScheduler } from './care-reminder.scheduler.js';
import { vietnamDayRangeUtc } from './care-reminder-time.js';

interface BuildCareDraftInput {
  householdId: string;
  text?: string;
  requestedUnitId?: string;
  speciesLabel?: string;
  source: CaptureDraftInput['fieldProvenance'][number]['source'];
  confidence?: number;
  now?: Date;
  /** Day the user picked on the card instead of the unit's own start day. */
  startDate?: string;
}

interface CarePlanContextDto {
  policyVersion: string;
  templateId: string;
  templateVersion: number;
  templateCode?: string;
  startDate: string;
  unit: {
    id: string;
    speciesId: string | null;
    speciesLabel: string;
    siteId: string;
    siteName: string;
  };
  weather: Record<string, unknown>;
  plantingSkipped: boolean;
  captureSessionId?: string;
}

export interface OpenCareTask {
  id: string;
  version: number;
  title: string;
  taskType: string;
  dueDate: string;
  dueTime: string | null;
  unitId: string;
  speciesLabel: string;
}

interface CareDraftTaskPayload {
  title: string;
  taskType: string;
  dueDate: string;
  dueTime?: string;
  safetyRequired: boolean;
  instructions?: string;
  stage?: string;
  expiresOn?: string;
}

/** "Tuần sau" reaches 13 days ahead; later on only the next turn of each work. */
const FULL_SCHEDULE_DAYS = 14;
/** Weather is forecast a week ahead, so later tasks need no advice yet. */
const WEATHER_ADVICE_DAYS = 7;
const PLAN_CONFIRMED_EVENT_TYPE = 'care.plan.confirmed';

@Injectable()
export class CarePlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly households: HouseholdService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Optional() private readonly safetyDecision?: SafetyDecisionService,
    @Optional() private readonly reminders?: CareReminderScheduler,
  ) {}

  /** Emits due/overdue reminders right after a plan commits instead of waiting for the next poll. */
  async triggerDueReminders(): Promise<void> {
    await this.reminders?.tick();
  }

  /**
   * Deterministically builds a CARE_PLAN Capture draft from an APPROVED
   * template, the production unit start date (Vietnam business date) and the
   * latest weather snapshot. Never writes CarePlan/CareTask rows.
   */
  async buildCaptureDraft(
    input: BuildCareDraftInput,
  ): Promise<CaptureDraftInput> {
    const now = input.now ?? this.clock.now();
    const { household } = await this.households.getHousehold(input.householdId);
    const units = await this.loadHouseholdUnits(input.householdId);
    const unit = this.selectUnit(units, input);
    if (!unit) {
      return {
        operation: 'CREATE',
        entityType: 'CARE_PLAN',
        payload: { intent: 'request_care_plan' },
        fieldProvenance: [],
        missingRequired: ['target'],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      };
    }
    const startDate = input.startDate ?? toVietnamDateString(unit.startDate);
    if (startDate !== toVietnamDateString(unit.startDate)) {
      await this.assertNotPlantedYet(this.prisma, input.householdId, unit);
    }
    const { weather, forecast } = await this.loadWeatherContext(
      household.provinceCode,
      household.communeCode,
      now,
    );
    const templates = await this.loadApprovedTemplates(
      household.provinceCode,
      now,
    );
    const template = templates.find((candidate) =>
      careTemplateMatches(candidate, {
        unit: {
          speciesId: unit.speciesId,
          speciesLabel: unit.speciesLabel,
          domain: unit.domain,
        },
      }),
    );
    const contextSnapshot = this.buildContextSnapshot({
      template: template ?? null,
      unit,
      startDate,
      weather,
      plantingSkipped: false,
    });
    if (!template) {
      return {
        operation: 'CREATE',
        entityType: 'CARE_PLAN',
        payload: {
          intent: 'request_care_plan',
          unitId: unit.id,
          speciesLabel: unit.speciesLabel,
          startDate,
          contextSnapshot,
          tasks: [],
        },
        fieldProvenance: [
          {
            path: 'unitId',
            value: unit.id,
            source: input.requestedUnitId ? 'context' : input.source,
            status: input.requestedUnitId ? 'auto' : 'confirmed',
          },
          {
            path: 'startDate',
            value: startDate,
            source: 'context',
            status: 'auto',
          },
        ],
        missingRequired: ['template'],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      };
    }
    const existingPlanting = await this.hasPlantingOnStartDate(
      this.prisma,
      input.householdId,
      unit.id,
      startDate,
    );
    const generated = generateCareTasksForTemplate({
      template,
      startDate,
      existingPlantingOnStart: existingPlanting,
      forecast,
      gardenNote: await this.gardenNote(this.prisma, unit.site.farmId),
      today: toVietnamDateString(now),
    });
    const tasks: CareDraftTaskPayload[] = generated.tasks;
    const missingRequired = tasks.length === 0 ? ['template'] : [];
    if (!missingRequired.length) {
      contextSnapshot.plantingSkipped = existingPlanting;
    }
    return {
      operation: 'CREATE',
      entityType: 'CARE_PLAN',
      payload: {
        intent: 'request_care_plan',
        unitId: unit.id,
        unit: {
          id: unit.id,
          speciesId: unit.speciesId,
          speciesLabel: unit.speciesLabel,
          siteId: unit.siteId,
          siteName: unit.site.name,
        },
        speciesLabel: unit.speciesLabel,
        templateId: template.id,
        templateVersion: template.version,
        templateCode: template.code,
        startDate,
        contextSnapshot,
        plantingSkipped: existingPlanting,
        tasks,
      },
      fieldProvenance: [
        {
          path: 'unitId',
          value: unit.id,
          source: input.requestedUnitId ? 'context' : input.source,
          status: input.requestedUnitId ? 'auto' : 'confirmed',
        },
        {
          path: 'templateId',
          value: template.id,
          source: 'context',
          status: 'auto',
        },
        {
          path: 'templateVersion',
          value: template.version,
          source: 'context',
          status: 'auto',
        },
        {
          path: 'startDate',
          value: startDate,
          source: input.startDate ? input.source : 'context',
          status: input.startDate ? 'confirmed' : 'auto',
        },
        {
          path: 'tasks',
          value: tasks.length,
          source: 'context',
          status: 'auto',
        },
      ],
      missingRequired,
      missingRecommended: [],
      warnings: generated.warnings,
      status: 'DRAFT',
    };
  }

  /**
   * Commits a confirm-time CARE_PLAN draft inside the caller's transaction.
   * Re-verifies the APPROVED template, regenerates canonical tasks (never
   * trusts client safety flags), supersedes any ACTIVE plan for the unit and
   * emits `care.plan.confirmed`.
   */
  async commitCaptureDraft(
    tx: Prisma.TransactionClient,
    input: {
      householdId: string;
      actorId: string;
      captureSessionId: string;
      draft: CaptureDraftInput;
    },
  ): Promise<Record<string, unknown>> {
    const payload = asRecord(input.draft.payload);
    const unitId = requireString(payload.unitId, 'unitId');
    const templateId = requireString(payload.templateId, 'templateId');
    const templateVersion = requirePositiveInt(
      payload.templateVersion,
      'templateVersion',
    );
    if (!isUUID(unitId)) {
      throw badRequest(
        'INVALID_CARE_PLAN_DRAFT',
        'Đơn vị sản xuất trong bản nháp không hợp lệ.',
        { field: 'unitId', value: unitId },
      );
    }
    if (!isUUID(templateId)) {
      throw badRequest(
        'INVALID_CARE_PLAN_DRAFT',
        'Mẫu kế hoạch chăm sóc trong bản nháp không hợp lệ.',
        { field: 'templateId', value: templateId },
      );
    }
    const payloadStartDate =
      typeof payload.startDate === 'string' &&
      isValidDateString(payload.startDate)
        ? payload.startDate
        : undefined;
    if (input.draft.entityType !== 'CARE_PLAN') {
      throw badRequest(
        'INVALID_CARE_PLAN_DRAFT',
        'Bản nháp kế hoạch chăm sóc cần loại thực thể CARE_PLAN.',
      );
    }
    if (payload.intent !== 'request_care_plan') {
      throw badRequest(
        'INVALID_CARE_PLAN_DRAFT',
        'Ỷ định bản nháp kế hoạch chăm sóc không hợp lệ.',
      );
    }
    const template = await tx.careTemplate.findUnique({
      where: { id: templateId },
    });
    if (
      !(template?.status === 'APPROVED' && template.version === templateVersion)
    ) {
      throw conflict(
        'CARE_TEMPLATE_UNAVAILABLE',
        'Mẫu kế hoạch chăm sóc không còn hiệu lực. Vui lòng tạo lại đề xuất.',
        {
          templateId,
          templateVersion,
          currentStatus: template?.status ?? null,
          currentVersion: template?.version ?? null,
        },
      );
    }
    const unit = await tx.productionUnit.findFirst({
      where: {
        id: unitId,
        site: { farm: { householdId: input.householdId } },
      },
      include: { site: true },
    });
    if (!unit) {
      throw notFound(
        'PRODUCTION_UNIT_NOT_FOUND',
        'Không tìm thấy đơn vị sản xuất của hộ.',
      );
    }
    if (unit.status !== 'ACTIVE') {
      throw conflict(
        'PRODUCTION_UNIT_INACTIVE',
        'Đơn vị sản xuất không còn hoạt động để lập kế hoạch.',
      );
    }
    const confirmedAt = this.clock.now();
    const household = await tx.household.findUnique({
      where: { id: input.householdId },
      select: { provinceCode: true },
    });
    const month = Number(toVietnamDateString(confirmedAt).slice(5, 7));
    if (
      !household ||
      !careTemplateMatches(template, {
        unit: {
          speciesId: unit.speciesId,
          speciesLabel: unit.speciesLabel,
          domain: unit.domain,
        },
        provinceCode: household.provinceCode,
        month,
      })
    ) {
      throw conflict(
        'CARE_TEMPLATE_SCOPE_MISMATCH',
        'Mẫu kế hoạch không còn phù hợp với loại cây hoặc khu vực của hộ.',
        {
          templateId,
          templateVersion,
          unitId: unit.id,
          householdId: input.householdId,
        },
      );
    }
    const unitStartDate = toVietnamDateString(unit.startDate);
    // Picking another day on the card moves the crop; any other difference
    // means the crop changed after the card was made.
    const pickedStart = input.draft.fieldProvenance.some(
      (entry) => entry.path === 'startDate' && entry.status === 'confirmed',
    )
      ? payloadStartDate
      : undefined;
    const startDate = pickedStart ?? unitStartDate;
    if (pickedStart && pickedStart !== unitStartDate) {
      assertPlannedStartDate(dateStringToUtcDate(pickedStart), confirmedAt);
      await this.assertNotPlantedYet(tx, input.householdId, unit);
      await tx.productionUnit.update({
        where: { id: unit.id },
        data: { startDate: dateStringToUtcDate(pickedStart) },
      });
    }
    if (payloadStartDate && payloadStartDate !== startDate) {
      throw conflict(
        'CARE_PLAN_STALE',
        'Ngày bắt đầu của đơn vị đã thay đổi. Vui lòng tạo lại đề xuất kế hoạch.',
        { expectedStartDate: startDate, draftStartDate: payloadStartDate },
      );
    }
    const payloadContext = asRecord(payload.contextSnapshot);
    const forecast = collectForecast(payloadContext);
    const plantingExists = await this.hasPlantingOnStartDate(
      tx,
      input.householdId,
      unit.id,
      startDate,
    );
    const generated = generateCareTasksForTemplate({
      template,
      startDate,
      existingPlantingOnStart: plantingExists,
      forecast,
      gardenNote: await this.gardenNote(tx, unit.site.farmId),
      today: toVietnamDateString(confirmedAt),
    });
    if (generated.tasks.length === 0) {
      throw conflict(
        'CARE_TEMPLATE_EMPTY',
        'Mẫu kế hoạch chăm sóc không còn việc nào để tạo.',
      );
    }
    const active = await tx.carePlan.findFirst({
      where: { unitId: unit.id, status: 'ACTIVE' },
    });
    let supersededPlanId: string | null = null;
    if (active) {
      await tx.carePlan.update({
        where: { id: active.id },
        data: { status: 'SUPERSEDED' },
      });
      await tx.careTask.updateMany({
        where: {
          planId: active.id,
          status: { in: ['PENDING', 'OVERDUE'] },
        },
        data: { status: 'CANCELLED' },
      });
      supersededPlanId = active.id;
    }
    const now = confirmedAt;
    const contextSnapshot: CarePlanContextDto = {
      policyVersion: CARE_POLICY_VERSION,
      templateId: template.id,
      templateVersion: template.version,
      templateCode: template.code,
      startDate,
      unit: {
        id: unit.id,
        speciesId: unit.speciesId,
        speciesLabel: unit.speciesLabel,
        siteId: unit.siteId,
        siteName: unit.site.name,
      },
      weather: asRecord(payloadContext.weather),
      plantingSkipped: plantingExists,
      captureSessionId: input.captureSessionId,
    };
    const planId = uuidv7();
    let plan: CarePlan;
    try {
      plan = await tx.carePlan.create({
        data: {
          id: planId,
          householdId: input.householdId,
          unitId: unit.id,
          templateId: template.id,
          templateVersion: template.version,
          status: 'ACTIVE',
          startDate: dateStringToUtcDate(startDate),
          contextSnapshot: contextSnapshot as unknown as Prisma.InputJsonValue,
          confirmedAt: now,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict(
          'CARE_PLAN_ALREADY_ACTIVE',
          'Đơn vị đã có kế hoạch chăm sóc đang hiệu lực. Vui lòng thử lại.',
          { unitId: unit.id },
        );
      }
      throw error;
    }
    const rows = generated.tasks.map((task) => ({
      id: uuidv7(),
      planId: plan.id,
      unitId: unit.id,
      title: task.title,
      taskType: task.taskType,
      stage: task.stage?.slice(0, 80) ?? null,
      instructions: task.instructions ?? null,
      dueDate: dateStringToUtcDate(task.dueDate),
      dueTime: task.dueTime ?? null,
      expiresOn: task.expiresOn ? dateStringToUtcDate(task.expiresOn) : null,
      status: 'PENDING' as const,
      safetyRequired: task.safetyRequired,
    }));
    await tx.careTask.createMany({ data: rows });
    const taskIds = rows.map((row) => row.id);
    await this.outbox.add(tx, {
      type: PLAN_CONFIRMED_EVENT_TYPE,
      aggregateId: plan.id,
      householdId: input.householdId,
      payload: {
        planId: plan.id,
        unitId: unit.id,
        templateId: template.id,
        templateVersion: template.version,
        startDate,
        taskIds,
        taskCount: taskIds.length,
        supersededPlanId,
        captureSessionId: input.captureSessionId,
      },
    });
    return {
      draftId: input.draft.id ?? null,
      entityType: 'CARE_PLAN',
      id: plan.id,
      planId: plan.id,
      unitId: unit.id,
      templateId: template.id,
      templateVersion: template.version,
      taskIds,
      supersededPlanId,
    };
  }

  /** Open tasks of active plans, earliest first; the ones that can move. */
  async listOpenTasks(householdId: string): Promise<OpenCareTask[]> {
    const tasks = await this.prisma.careTask.findMany({
      where: {
        plan: { householdId, status: 'ACTIVE' },
        status: { in: ['PENDING', 'OVERDUE'] },
      },
      orderBy: [{ dueDate: 'asc' }, { dueTime: 'asc' }, { createdAt: 'asc' }],
    });
    if (tasks.length === 0) return [];
    const units = await this.loadHouseholdUnits(householdId);
    const labels = new Map(units.map((unit) => [unit.id, unit.speciesLabel]));
    return tasks.map((task) => ({
      id: task.id,
      version: task.version,
      title: task.title,
      taskType: task.taskType.toLowerCase(),
      dueDate: utcDateToDateString(task.dueDate),
      dueTime: task.dueTime,
      unitId: task.unitId,
      speciesLabel: labels.get(task.unitId) ?? '',
    }));
  }

  todayDate(): string {
    return toVietnamDateString(this.clock.now());
  }

  /** Commits a confirmed "dời lịch" draft inside the capture transaction. */
  async commitRescheduleDraft(
    tx: Prisma.TransactionClient,
    input: { householdId: string; draft: CaptureDraftInput },
  ): Promise<Record<string, unknown>> {
    const { targetId, baseVersion, payload } = input.draft;
    const dueDate = payload.dueDate;
    if (
      !targetId ||
      !isUUID(targetId) ||
      typeof baseVersion !== 'number' ||
      !isValidDateString(dueDate)
    ) {
      throw badRequest(
        'INVALID_RESCHEDULE_DRAFT',
        'Bản nháp dời lịch chưa đủ việc và ngày mới.',
      );
    }
    const today = this.todayDate();
    if (dueDate < today) {
      throw badRequest(
        'INVALID_DUE_DATE',
        'Ngày mới đã qua. Vui lòng chọn từ hôm nay trở đi.',
        { dueDate },
      );
    }
    const changed = await tx.careTask.updateMany({
      where: {
        id: targetId,
        version: baseVersion,
        status: { in: ['PENDING', 'OVERDUE'] },
        plan: { householdId: input.householdId, status: 'ACTIVE' },
      },
      data: {
        dueDate: dateStringToUtcDate(dueDate),
        ...(isValidTimeString(payload.dueTime)
          ? { dueTime: payload.dueTime }
          : {}),
        expiresOn: null,
        status: 'PENDING',
        version: { increment: 1 },
      },
    });
    if (changed.count === 0) {
      throw conflict(
        'CARE_TASK_VERSION_CONFLICT',
        'Việc chăm sóc đã thay đổi hoặc không còn trong lịch. Vui lòng yêu cầu dời lại.',
      );
    }
    return {
      draftId: input.draft.id ?? null,
      entityType: 'CARE_TASK',
      id: targetId,
      dueDate,
    };
  }

  async proposePlan(input: {
    householdId: string;
    text: string;
    speciesLabel?: string;
    unitId?: string;
  }) {
    const draft = await this.buildCaptureDraft({
      householdId: input.householdId,
      text: input.text,
      ...(input.speciesLabel ? { speciesLabel: input.speciesLabel } : {}),
      ...(input.unitId ? { requestedUnitId: input.unitId } : {}),
      source: 'user_text',
      confidence: 1,
    });
    if (draft.missingRequired.length > 0) {
      const missing = draft.missingRequired;
      return {
        available: true as const,
        proposal: {
          summary: missing.includes('target')
            ? 'Cần chọn nơi trồng, nuôi hoặc cây/con để lập kế hoạch chăm sóc.'
            : 'Chưa có mẫu kế hoạch chăm sóc đã duyệt cho loài này. Vui lòng bổ sung thông tin để tiếp tục.',
          tasks: [],
        },
        draft: { drafts: [draft] },
      };
    }
    const payload = asRecord(draft.payload);
    const tasks = Array.isArray(payload.tasks) ? payload.tasks : [];
    const templateId = String(payload.templateId ?? '');
    const templateVersion = Number(payload.templateVersion ?? 1);
    const speciesLabel = String(payload.speciesLabel ?? 'cây');
    return {
      available: true as const,
      proposal: {
        summary: `Kế hoạch chăm sóc ${speciesLabel}: ${tasks.length} lượt việc, bắt đầu ngày ${displayDate(String(payload.startDate ?? ''))}, đến ngày ${displayDate(String(asRecord(tasks.at(-1)).dueDate ?? ''))}.`,
        tasks: tasks.map((task) => {
          const item = asRecord(task);
          return {
            title: String(item.title ?? ''),
            taskType: String(item.taskType ?? ''),
            dueDate: String(item.dueDate ?? ''),
            ...(typeof item.stage === 'string' ? { stage: item.stage } : {}),
            ...(typeof item.dueTime === 'string'
              ? { dueTime: item.dueTime }
              : {}),
            safetyRequired: item.safetyRequired === true,
          };
        }),
        templateRef: { templateId, version: templateVersion },
      },
      draft: { drafts: [draft] },
    };
  }

  async getActivePlanContext(householdId: string, unitIds: string[]) {
    if (unitIds.length === 0) {
      return {
        available: true,
        policyVersion: CARE_POLICY_VERSION,
        activePlan: null,
        activePlans: [],
        upcomingTasks: [],
      };
    }
    const plans = await this.prisma.carePlan.findMany({
      where: {
        householdId,
        unitId: { in: unitIds },
        status: 'ACTIVE',
      },
      orderBy: { confirmedAt: 'desc' },
    });
    // Every crop has its own plan; the nearest work of all of them comes first.
    // Further on, daily feeding must not hide the vaccine or the harvest.
    const horizon = dateStringToUtcDate(
      addDaysToDateString(this.todayDate(), FULL_SCHEDULE_DAYS),
    );
    const open = {
      planId: { in: plans.map((plan) => plan.id) },
      status: { in: ['PENDING', 'OVERDUE'] },
    } satisfies Prisma.CareTaskWhereInput;
    const orderBy = [
      { dueDate: 'asc' },
      { dueTime: 'asc' },
      { createdAt: 'asc' },
    ] satisfies Prisma.CareTaskOrderByWithRelationInput[];
    const [near, later] = await Promise.all([
      this.prisma.careTask.findMany({
        where: { ...open, dueDate: { lte: horizon } },
        orderBy,
      }),
      this.prisma.careTask.findMany({
        where: { ...open, dueDate: { gt: horizon } },
        orderBy,
        distinct: ['planId', 'title'],
      }),
    ]);
    const tasks = [...near, ...later];
    const activePlans = plans.map((plan) => ({
      id: plan.id,
      unitId: plan.unitId,
      templateId: plan.templateId,
      templateVersion: plan.templateVersion,
      startDate: utcDateToDateString(plan.startDate),
      status: plan.status,
    }));
    return {
      available: true,
      policyVersion: CARE_POLICY_VERSION,
      activePlan: activePlans[0] ?? null,
      activePlans,
      upcomingTasks: tasks.map((task) => ({
        id: task.id,
        planId: task.planId,
        unitId: task.unitId,
        title: task.title,
        taskType: task.taskType,
        dueDate: utcDateToDateString(task.dueDate),
        dueTime: task.dueTime,
        status: task.status,
        safetyRequired: task.safetyRequired,
        completedEventId: task.completedEventId,
      })),
    };
  }

  /**
   * How far each growing crop or herd is, counted from its start day and the
   * approved template. Without a template only the age is known.
   */
  async describeGrowth(householdId: string, unitIds: string[]) {
    if (unitIds.length === 0) return [];
    const now = this.clock.now();
    const today = toVietnamDateString(now);
    const [{ household }, units, plans] = await Promise.all([
      this.households.getHousehold(householdId),
      this.prisma.productionUnit.findMany({
        where: {
          id: { in: unitIds },
          status: 'ACTIVE',
          site: { farm: { householdId } },
        },
        include: { site: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.carePlan.findMany({
        where: { householdId, unitId: { in: unitIds }, status: 'ACTIVE' },
        include: {
          tasks: {
            where: { status: { in: ['PENDING', 'OVERDUE'] } },
            orderBy: { dueDate: 'asc' },
          },
        },
      }),
    ]);
    const [approved, planned] = await Promise.all([
      this.loadApprovedTemplates(household.provinceCode, now),
      // A running plan keeps the template it was made from.
      this.prisma.careTemplate.findMany({
        where: { id: { in: plans.map((plan) => plan.templateId) } },
      }),
    ]);
    return units.map((unit) => {
      const plan = plans.find((item) => item.unitId === unit.id);
      const matching = approved.find((template) =>
        careTemplateMatches(template, { unit }),
      );
      const template =
        planned.find((item) => item.id === plan?.templateId) ?? matching;
      const startDate = toVietnamDateString(unit.startDate);
      const harvestTask = plan?.tasks.find((task) =>
        isPreHarvestCareTaskType(task.taskType),
      );
      return {
        unitId: unit.id,
        speciesLabel: unit.speciesLabel,
        siteName: unit.site.name,
        startDate,
        ageDays: daysBetweenDateStrings(startDate, today),
        hasPlan: Boolean(plan),
        // A plan that ran out, as the 60-day basic one does, can be made again.
        canPlan: !plan?.tasks.length && Boolean(matching),
        growth:
          template && !isBasicCareTemplate(template)
            ? growthOf({
                stages: parseCareTemplate(template).stages,
                startDate,
                today,
                ...(harvestTask
                  ? {
                      plannedHarvestDate: utcDateToDateString(
                        harvestTask.dueDate,
                      ),
                    }
                  : {}),
              })
            : null,
      };
    });
  }

  /**
   * Proposal-only weather adjustments for upcoming/open care tasks. Reads
   * impact policy output; never changes task/plan rows or safetyRequired.
   */
  async weatherSuggestions(householdId: string) {
    const now = this.clock.now();
    const today = toVietnamDateString(now);
    const [tasks, units, { household }] = await Promise.all([
      this.prisma.careTask.findMany({
        where: {
          plan: { householdId, status: 'ACTIVE' },
          status: { in: ['PENDING', 'OVERDUE'] },
          dueDate: {
            lte: dateStringToUtcDate(
              addDaysToDateString(today, WEATHER_ADVICE_DAYS),
            ),
          },
        },
        orderBy: [{ dueDate: 'asc' }, { dueTime: 'asc' }, { createdAt: 'asc' }],
        take: 100,
      }),
      this.prisma.productionUnit.findMany({
        where: { status: 'ACTIVE', site: { farm: { householdId } } },
        select: {
          id: true,
          domain: true,
          speciesId: true,
          speciesLabel: true,
          status: true,
          startDate: true,
        },
        orderBy: { id: 'asc' },
      }),
      this.households.getHousehold(householdId),
    ]);
    const provinceCode = household.provinceCode.trim().toUpperCase();
    const communeCode = household.communeCode.trim().toUpperCase();
    const [snapshot, alertRows] = await Promise.all([
      this.prisma.weatherSnapshot.findFirst({
        where: {
          provinceCode,
          communeCode,
          latitude: null,
          longitude: null,
          validUntil: { gt: now },
        },
        orderBy: { fetchedAt: 'desc' },
      }),
      this.prisma.weatherAlert.findMany({
        where: {
          status: 'ACTIVE',
          validFrom: { lte: now },
          validTo: { gt: now },
        },
        orderBy: [{ severity: 'desc' }, { validTo: 'asc' }],
      }),
    ]);
    const alerts = alertRows.filter((alert) =>
      alertAppliesToLocation(alert, provinceCode, communeCode),
    );
    const impact = evaluateWeatherImpact({ now, snapshot, alerts, units });
    const activeUnitIds = new Set(units.map((unit) => unit.id));
    const openTasks = tasks
      .filter((task) => activeUnitIds.has(task.unitId))
      .map((task) => ({
        taskId: task.id,
        planId: task.planId,
        unitId: task.unitId,
        title: task.title,
        taskType: task.taskType,
        dueDate: utcDateToDateString(task.dueDate),
        dueTime: task.dueTime,
        status: task.status,
      }));
    return {
      policyVersion: impact.policyVersion,
      timezone: VIETNAM_TIMEZONE,
      date: today,
      generatedAt: now.toISOString(),
      proposalOnly: true,
      affectedUnitIds: impact.affectedUnitIds,
      suggestions: suggestCareTaskAdjustments(openTasks, impact.impacts),
    };
  }

  async today(householdId: string) {
    const now = this.clock.now();
    const today = toVietnamDateString(now);
    const tomorrow = addDaysToDateString(today, 1);
    const tasks = await this.prisma.careTask.findMany({
      where: {
        plan: { householdId, status: 'ACTIVE' },
        status: { in: ['PENDING', 'OVERDUE'] },
        dueDate: { lte: dateStringToUtcDate(tomorrow) },
      },
      include: { plan: true },
      orderBy: [{ dueDate: 'asc' }, { dueTime: 'asc' }, { createdAt: 'asc' }],
    });
    const unitIds = [...new Set(tasks.map((task) => task.unitId))];
    const units = unitIds.length
      ? await this.prisma.productionUnit.findMany({
          where: { id: { in: unitIds } },
          include: { site: true },
        })
      : [];
    const unitById = new Map(units.map((unit) => [unit.id, unit]));
    const buckets = {
      today: [] as Array<Record<string, unknown>>,
      tomorrow: [] as Array<Record<string, unknown>>,
      overdue: [] as Array<Record<string, unknown>>,
    };
    for (const task of tasks) {
      const dueDate = utcDateToDateString(task.dueDate);
      const view = this.presentTask(task, task.plan, unitById.get(task.unitId));
      if (dueDate < today) buckets.overdue.push(view);
      else if (dueDate === today) buckets.today.push(view);
      else if (dueDate === tomorrow) buckets.tomorrow.push(view);
    }
    return {
      timezone: VIETNAM_TIMEZONE,
      date: today,
      today: buckets.today,
      tomorrow: buckets.tomorrow,
      overdue: buckets.overdue,
    };
  }

  async listPlans(householdId: string) {
    const plans = await this.prisma.carePlan.findMany({
      where: { householdId },
      include: {
        tasks: {
          orderBy: [
            { dueDate: 'asc' },
            { dueTime: 'asc' },
            { createdAt: 'asc' },
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items: plans.map((plan) => this.presentPlan(plan, plan.tasks)) };
  }

  async getPlan(householdId: string, planId: string) {
    const plan = await this.prisma.carePlan.findFirst({
      where: { id: planId, householdId },
      include: {
        tasks: {
          orderBy: [
            { dueDate: 'asc' },
            { dueTime: 'asc' },
            { createdAt: 'asc' },
          ],
        },
      },
    });
    if (!plan) {
      throw notFound(
        'CARE_PLAN_NOT_FOUND',
        'Không tìm thấy kế hoạch chăm sóc.',
      );
    }
    return this.presentPlan(plan, plan.tasks);
  }

  /**
   * Completes a normal care task and records exactly one linked EventLog in
   * the same transaction. Safety-required tasks (fertilize/spray/harvest) are
   * rejected with guidance to the safety/record_input_application flow.
   */
  async completeTask(
    householdId: string,
    actorId: string,
    taskId: string,
    input: { idempotencyKey?: string; outputType?: OutputType },
  ) {
    const task = await this.findOwnedTask(householdId, taskId);
    const isHarvestTask = isPreHarvestCareTaskType(task.taskType);
    if (task.safetyRequired && !isHarvestTask) {
      throw conflict(
        'CARE_TASK_SAFETY_REQUIRED',
        'Việc bón phân/phun thuốc cần xử lý qua luồng an toàn trước khi hoàn thành.',
        {
          taskId: task.id,
          careTaskId: task.id,
          action: 'OPEN_SAFETY_FLOW',
          intent: 'record_input_application',
          deepLink: `/farm?taskId=${task.id}`,
          safetyRequired: true,
        },
      );
    }
    const key = input.idempotencyKey?.trim() || `care.task.complete:${task.id}`;
    if (task.status === 'DONE') {
      if (!input.idempotencyKey || task.idempotencyKey === key) {
        return this.completionResult(task, task.plan, true);
      }
      throw conflict(
        'CARE_TASK_ALREADY_COMPLETED',
        'Việc chăm sóc đã hoàn thành với mã idempotency khác.',
        { taskId: task.id, completedEventId: task.completedEventId },
      );
    }
    if (task.status === 'SKIPPED' || task.status === 'CANCELLED') {
      throw conflict(
        'CARE_TASK_NOT_COMPLETABLE',
        'Việc chăm sóc đã bỏ qua hoặc bị hủy.',
        { status: task.status },
      );
    }
    if (task.plan.status !== 'ACTIVE') {
      throw conflict(
        'CARE_PLAN_CLOSED',
        'Kế hoạch chăm sóc không còn hiệu lực.',
        { planStatus: task.plan.status },
      );
    }
    const keyOwner = await this.prisma.careTask.findFirst({
      where: { idempotencyKey: key },
    });
    if (keyOwner && keyOwner.id !== task.id) {
      throw conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'Idempotency key đã được dùng cho việc khác.',
      );
    }
    if (keyOwner?.id === task.id && keyOwner.status === 'DONE') {
      const plan = await this.prisma.carePlan.findUniqueOrThrow({
        where: { id: keyOwner.planId },
      });
      return this.completionResult(keyOwner, plan, true);
    }
    const unit = await this.loadUnit(task.unitId, householdId);
    const now = this.clock.now();
    let outcome: {
      task: CareTask & { plan: CarePlan };
      event: {
        id: string;
        eventType: string;
        occurredAt: Date;
        unitId: string;
        siteId: string | null;
      } | null;
      replayed: boolean;
    };
    try {
      outcome = await this.prisma.$transaction(async (tx) => {
        if (task.safetyRequired) {
          if (!this.safetyDecision) {
            throw conflict(
              'CARE_TASK_SAFETY_REQUIRED',
              'Chưa thể xác thực an toàn trước thu hoạch.',
              {
                careTaskId: task.id,
                action: 'OPEN_SAFETY_FLOW',
                deepLink: `/farm?taskId=${task.id}`,
              },
            );
          }
          const check = await this.safetyDecision.evaluatePreHarvest(
            { householdId, accountId: actorId },
            {
              checkType: 'PRE_HARVEST',
              unitId: task.unitId,
              ...(input.outputType ? { outputType: input.outputType } : {}),
              actionType: 'HARVEST_CHECK',
            },
            now,
            tx,
          );
          if (check.verdict === 'C' || check.dataCompleteness < 100) {
            throw unprocessable(
              'CARE_TASK_SAFETY_CHECK_FAILED',
              'Chưa đạt kiểm tra an toàn trước thu hoạch; chưa thể hoàn thành việc thu hoạch.',
              {
                careTaskId: task.id,
                action: 'OPEN_SAFETY_FLOW',
                deepLink: `/farm?taskId=${task.id}`,
                verdict: check.verdict,
                dataCompleteness: check.dataCompleteness,
                reasonCodes: check.reasonCodes,
                checkId: check.checkId,
              },
            );
          }
        }
        const updated = await tx.careTask.updateMany({
          where: {
            id: task.id,
            status: { in: ['PENDING', 'OVERDUE'] },
            version: task.version,
            completedEventId: null,
          },
          data: {
            status: 'DONE',
            completedAt: now,
            idempotencyKey: key,
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          const current = await tx.careTask.findUniqueOrThrow({
            where: { id: task.id },
            include: { plan: true },
          });
          if (current.status === 'DONE' && current.idempotencyKey === key) {
            const event = current.completedEventId
              ? await tx.eventLog.findUnique({
                  where: { id: current.completedEventId },
                })
              : null;
            return {
              task: current,
              event: careEventSummary(event, current.unitId),
              replayed: true,
            };
          }
          throw conflict(
            'CARE_TASK_NOT_COMPLETABLE',
            'Việc chăm sóc đã thay đổi trạng thái. Vui lòng tải lại.',
            { status: current.status, version: current.version },
          );
        }
        const eventId = uuidv7();
        const dueDate = utcDateToDateString(task.dueDate);
        const eventType = eventTypeForCareTask(task.taskType);
        const note = `Hoàn thành việc: ${task.title}`;
        await tx.eventLog.create({
          data: {
            id: eventId,
            householdId,
            unitId: task.unitId,
            siteId: unit?.siteId ?? null,
            eventType,
            occurredAt: now,
            timePrecision: 'EXACT',
            source: 'MANUAL',
            payload: {
              note,
              taskId: task.id,
              planId: task.planId,
              taskType: task.taskType,
              dueDate,
              careTaskId: task.id,
            },
            createdBy: actorId,
          },
        });
        await tx.careTask.update({
          where: { id: task.id },
          data: { completedEventId: eventId },
        });
        const fresh = await tx.careTask.findUniqueOrThrow({
          where: { id: task.id },
          include: { plan: true },
        });
        return {
          task: fresh,
          event: {
            id: eventId,
            eventId,
            eventType,
            occurredAt: now,
            unitId: task.unitId,
            siteId: unit?.siteId ?? null,
          },
          replayed: false,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const raced = await this.prisma.careTask.findFirst({
          where: { idempotencyKey: key },
          include: { plan: true },
        });
        if (raced?.id === task.id && raced.status === 'DONE') {
          return this.completionResult(raced, raced.plan, true);
        }
        throw conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key đã được dùng cho việc khác.',
        );
      }
      throw error;
    }
    const unitView = unit ? this.unitSummary(unit) : null;
    return {
      task: this.presentTask(outcome.task, outcome.task.plan, unit, unitView),
      event: outcome.event,
      replayed: outcome.replayed,
    };
  }

  async resolveTaskForApplication(
    householdId: string,
    taskId: string,
    idempotencyKey?: string,
  ) {
    const task = await this.findOwnedTask(householdId, taskId);
    if (!task.safetyRequired) {
      throw badRequest(
        'CARE_TASK_NOT_SAFETY_REQUIRED',
        'Việc chăm sóc này không cần luồng an toàn.',
      );
    }
    const unit = await this.loadUnit(task.unitId, householdId);
    if (!unit) {
      throw notFound(
        'PRODUCTION_UNIT_NOT_FOUND',
        'Không tìm thấy đơn vị sản xuất thuộc hộ.',
      );
    }
    if (task.status === 'DONE') {
      const key = idempotencyKey?.trim() || undefined;
      if (key && task.idempotencyKey === key) {
        const event = task.completedEventId
          ? await this.prisma.eventLog.findUnique({
              where: { id: task.completedEventId },
            })
          : null;
        return { task, unit, replayed: true, event };
      }
      throw conflict(
        'CARE_TASK_ALREADY_COMPLETED',
        'Việc chăm sóc đã hoàn thành.',
        { taskId: task.id },
      );
    }
    if (task.status !== 'PENDING' && task.status !== 'OVERDUE') {
      throw conflict(
        'CARE_TASK_NOT_COMPLETABLE',
        'Việc chăm sóc đã bỏ qua hoặc bị hủy.',
        { status: task.status },
      );
    }
    if (task.plan.status !== 'ACTIVE') {
      throw conflict(
        'CARE_PLAN_CLOSED',
        'Kế hoạch chăm sóc không còn hiệu lực.',
        { planStatus: task.plan.status },
      );
    }
    return { task, unit, replayed: false, event: null };
  }

  async completeTaskFromApplication(
    tx: Prisma.TransactionClient,
    input: {
      householdId: string;
      actorId: string;
      taskId: string;
      eventId: string;
      idempotencyKey?: string;
      completedAt?: Date;
    },
  ): Promise<void> {
    const now = input.completedAt ?? this.clock.now();
    const key = input.idempotencyKey?.trim() || undefined;
    if (key) {
      const keyOwner = await tx.careTask.findFirst({
        where: { idempotencyKey: key },
      });
      if (keyOwner && keyOwner.id !== input.taskId) {
        throw conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key đã được dùng cho việc khác.',
        );
      }
    }
    const updated = await tx.careTask.updateMany({
      where: {
        id: input.taskId,
        plan: { householdId: input.householdId, status: 'ACTIVE' },
        status: { in: ['PENDING', 'OVERDUE'] },
        completedEventId: null,
      },
      data: {
        status: 'DONE',
        completedAt: now,
        completedEventId: input.eventId,
        ...(key ? { idempotencyKey: key } : {}),
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      const current = await tx.careTask.findFirst({
        where: { id: input.taskId, plan: { householdId: input.householdId } },
      });
      if (
        current?.status === 'DONE' &&
        current.completedEventId === input.eventId
      ) {
        return;
      }
      throw conflict(
        'CARE_TASK_NOT_COMPLETABLE',
        'Việc chăm sóc đã thay đổi trạng thái. Vui lòng tải lại.',
        current
          ? { status: current.status, version: current.version }
          : undefined,
      );
    }
  }

  async skipTask(
    householdId: string,
    taskId: string,
    input: { reason?: string; idempotencyKey?: string },
  ) {
    const task = await this.findOwnedTask(householdId, taskId);
    if (task.plan.status !== 'ACTIVE') {
      throw conflict(
        'CARE_PLAN_CLOSED',
        'Kế hoạch chăm sóc không còn hiệu lực.',
        { planStatus: task.plan.status },
      );
    }
    if (task.status === 'DONE') {
      throw conflict(
        'CARE_TASK_ALREADY_COMPLETED',
        'Việc chăm sóc đã hoàn thành, không thể bỏ qua.',
      );
    }
    if (task.status === 'CANCELLED') {
      throw conflict('CARE_TASK_CANCELLED', 'Việc chăm sóc đã bị hủy.');
    }
    const key = input.idempotencyKey?.trim() || undefined;
    const reason = input.reason?.trim() ? input.reason.trim() : null;
    if (key) {
      const keyOwner = await this.prisma.careTask.findFirst({
        where: { idempotencyKey: key },
      });
      if (keyOwner && keyOwner.id !== task.id) {
        throw conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key đã được dùng cho việc khác.',
        );
      }
    }
    if (task.status === 'SKIPPED') {
      if (key && task.idempotencyKey && task.idempotencyKey !== key) {
        throw conflict(
          'CARE_TASK_ALREADY_SKIPPED',
          'Việc chăm sóc đã được bỏ qua với mã idempotency khác.',
          { taskId: task.id },
        );
      }
      const unit = await this.loadUnit(task.unitId, householdId);
      return this.presentTask(task, task.plan, unit);
    }
    let changed: { count: number };
    try {
      changed = await this.prisma.careTask.updateMany({
        where: {
          id: task.id,
          status: { in: ['PENDING', 'OVERDUE'] },
          plan: { status: 'ACTIVE' },
        },
        data: {
          status: 'SKIPPED',
          skippedReason: reason,
          ...(key ? { idempotencyKey: key } : {}),
          version: { increment: 1 },
        },
      });
    } catch (error) {
      if (key && isUniqueViolation(error)) {
        throw conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key đã được dùng cho việc khác.',
        );
      }
      throw error;
    }
    const current = await this.prisma.careTask.findUniqueOrThrow({
      where: { id: task.id },
      include: { plan: true },
    });
    if (changed.count === 0) {
      if (current.plan.status !== 'ACTIVE') {
        throw conflict(
          'CARE_PLAN_CLOSED',
          'Kế hoạch chăm sóc không còn hiệu lực.',
          { planStatus: current.plan.status },
        );
      }
      if (current.status === 'SKIPPED') {
        if (key && current.idempotencyKey && current.idempotencyKey !== key) {
          throw conflict(
            'CARE_TASK_ALREADY_SKIPPED',
            'Việc chăm sóc đã được bỏ qua với mã idempotency khác.',
            { taskId: current.id },
          );
        }
        const unit = await this.loadUnit(current.unitId, householdId);
        return this.presentTask(current, current.plan, unit);
      }
      if (current.status === 'DONE') {
        throw conflict(
          'CARE_TASK_ALREADY_COMPLETED',
          'Việc chăm sóc đã hoàn thành, không thể bỏ qua.',
          { status: current.status },
        );
      }
      throw conflict(
        'CARE_TASK_NOT_SKIPPABLE',
        'Việc chăm sóc đã thay đổi trạng thái. Vui lòng tải lại.',
        { status: current.status, version: current.version },
      );
    }
    const unit = await this.loadUnit(current.unitId, householdId);
    return this.presentTask(current, current.plan, unit);
  }

  async rescheduleTask(
    householdId: string,
    taskId: string,
    input: {
      dueDate: string;
      dueTime?: string | null;
      expectedVersion: number;
      /** Accepted for client idempotency contract; replay is detected from version + target state. */
      idempotencyKey?: string;
    },
  ) {
    if (!isValidDateString(input.dueDate)) {
      throw badRequest(
        'INVALID_DUE_DATE',
        'Ngày đến hạn cần theo định dạng YYYY-MM-DD.',
      );
    }
    if (
      input.dueTime !== undefined &&
      input.dueTime !== null &&
      !isValidTimeString(input.dueTime)
    ) {
      throw badRequest(
        'INVALID_DUE_TIME',
        'Giờ đến hạn cần theo định dạng HH:MM.',
      );
    }
    const task = await this.findOwnedTask(householdId, taskId);
    if (task.plan.status !== 'ACTIVE') {
      throw conflict(
        'CARE_PLAN_CLOSED',
        'Kế hoạch chăm sóc không còn hiệu lực.',
        { planStatus: task.plan.status },
      );
    }
    if (
      task.status === 'DONE' ||
      task.status === 'SKIPPED' ||
      task.status === 'CANCELLED'
    ) {
      throw conflict(
        'CARE_TASK_NOT_RESCHEDULABLE',
        'Việc chăm sóc đã đóng, không thể dời lịch.',
        { status: task.status },
      );
    }
    const dueTime =
      input.dueTime === undefined
        ? task.dueTime
        : input.dueTime === null || input.dueTime === ''
          ? null
          : input.dueTime;
    if (task.version !== input.expectedVersion) {
      const replayed =
        task.version === input.expectedVersion + 1 &&
        utcDateToDateString(task.dueDate) === input.dueDate &&
        (task.dueTime ?? null) === dueTime;
      if (replayed) {
        const unit = await this.loadUnit(task.unitId, householdId);
        return this.presentTask(task, task.plan, unit);
      }
      throw conflict(
        'CARE_TASK_VERSION_CONFLICT',
        'Việc chăm sóc đã thay đổi. Vui lòng tải lại trước khi dời lịch.',
        {
          currentVersion: task.version,
          expectedVersion: input.expectedVersion,
        },
      );
    }
    const today = toVietnamDateString(this.clock.now());
    const changed = await this.prisma.careTask.updateMany({
      where: { id: task.id, version: input.expectedVersion },
      data: {
        dueDate: dateStringToUtcDate(input.dueDate),
        dueTime,
        expiresOn: null,
        status:
          task.status === 'OVERDUE' && input.dueDate >= today
            ? 'PENDING'
            : task.status,
        version: { increment: 1 },
      },
    });
    if (changed.count === 0) {
      const current = await this.findOwnedTask(householdId, taskId);
      throw conflict(
        'CARE_TASK_VERSION_CONFLICT',
        'Việc chăm sóc đã thay đổi. Vui lòng tải lại trước khi dời lịch.',
        { currentVersion: current.version },
      );
    }
    const updated = await this.prisma.careTask.findUniqueOrThrow({
      where: { id: task.id },
      include: { plan: true },
    });
    const unit = await this.loadUnit(updated.unitId, householdId);
    return this.presentTask(updated, updated.plan, unit);
  }

  private async completionResult(
    task: CareTask,
    plan: CarePlan,
    replayed: boolean,
  ) {
    const event = task.completedEventId
      ? await this.prisma.eventLog.findUnique({
          where: { id: task.completedEventId },
        })
      : null;
    const unit = await this.loadUnit(task.unitId, plan.householdId);
    return {
      task: this.presentTask(task, plan, unit),
      event: careEventSummary(event, task.unitId),
      replayed,
    };
  }

  private presentPlan(plan: CarePlan, tasks: CareTask[]) {
    return {
      id: plan.id,
      planId: plan.id,
      householdId: plan.householdId,
      unitId: plan.unitId,
      templateId: plan.templateId,
      templateVersion: plan.templateVersion,
      status: plan.status,
      startDate: utcDateToDateString(plan.startDate),
      contextSnapshot: asRecord(plan.contextSnapshot),
      confirmedAt: plan.confirmedAt,
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
      tasks: tasks.map((task) => this.presentTask(task, plan, null)),
    };
  }

  private presentTask(
    task: CareTask,
    plan: CarePlan,
    unit: (ProductionUnit & { site?: Site | null }) | null | undefined,
    unitView?: {
      id: string;
      speciesId: string | null;
      speciesLabel: string;
      siteId: string;
      siteName: string | null;
    } | null,
  ) {
    return {
      id: task.id,
      taskId: task.id,
      planId: task.planId,
      unitId: task.unitId,
      title: task.title,
      taskType: task.taskType,
      stage: task.stage,
      instructions: task.instructions,
      dueDate: utcDateToDateString(task.dueDate),
      dueTime: task.dueTime,
      status: task.status,
      safetyRequired: task.safetyRequired,
      completedEventId: task.completedEventId,
      completedAt: task.completedAt,
      skippedReason: task.skippedReason,
      version: task.version,
      actions: careTaskActions(task.status, task.safetyRequired),
      unit: unitView ?? (unit ? this.unitSummary(unit) : null),
      plan: {
        id: plan.id,
        status: plan.status,
        unitId: plan.unitId,
        templateId: plan.templateId,
        templateVersion: plan.templateVersion,
        startDate: utcDateToDateString(plan.startDate),
      },
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
  }

  private unitSummary(unit: ProductionUnit & { site?: Site | null }) {
    return {
      id: unit.id,
      speciesId: unit.speciesId,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      siteName: unit.site?.name ?? null,
    };
  }

  private async findOwnedTask(householdId: string, taskId: string) {
    const task = await this.prisma.careTask.findFirst({
      where: { id: taskId, plan: { householdId } },
      include: { plan: true },
    });
    if (!task) {
      throw notFound('CARE_TASK_NOT_FOUND', 'Không tìm thấy việc chăm sóc.');
    }
    return task;
  }

  private loadUnit(unitId: string, householdId: string) {
    return this.prisma.productionUnit.findFirst({
      where: { id: unitId, site: { farm: { householdId } } },
      include: { site: true },
    });
  }

  private async loadHouseholdUnits(householdId: string) {
    const units = await this.prisma.productionUnit.findMany({
      where: { site: { farm: { householdId } } },
      include: { site: true },
      orderBy: { createdAt: 'asc' },
    });
    return units;
  }

  private selectUnit(
    units: Array<ProductionUnit & { site: Site }>,
    input: Pick<
      BuildCareDraftInput,
      'requestedUnitId' | 'speciesLabel' | 'text'
    >,
  ): (ProductionUnit & { site: Site }) | null {
    const active = units.filter((unit) => unit.status === 'ACTIVE');
    if (active.length === 0) return null;
    // New user text wins over a stale requested/context unit (e.g. a
    // clarification reply that switches from chili to leafy greens).
    if (input.text?.trim()) {
      const byText = matchCareUnitByText(active, input.text);
      if (byText) return byText;
    }
    if (input.requestedUnitId) {
      const requested = active.find(
        (unit) => unit.id === input.requestedUnitId,
      );
      if (requested) return requested;
    }
    if (input.speciesLabel?.trim()) {
      const species = normalizeText(input.speciesLabel);
      const matches = active.filter((unit) => {
        const label = normalizeText(unit.speciesLabel);
        return (
          unit.speciesId === input.speciesLabel?.trim() ||
          label.includes(species) ||
          species.includes(label)
        );
      });
      if (matches.length === 1) return matches[0] ?? null;
    }
    return null;
  }

  private async loadApprovedTemplates(provinceCode: string, now: Date) {
    const templates = await this.prisma.careTemplate.findMany({
      where: { status: 'APPROVED' },
      orderBy: [{ version: 'desc' }, { code: 'asc' }],
    });
    const month = Number(toVietnamDateString(now).slice(5, 7));
    const matching = templates.filter((template) =>
      careTemplateMatches(template, { provinceCode, month }),
    );
    // Callers take the first match: a schedule for the species beats the basic one.
    return [
      ...matching.filter((template) => !isBasicCareTemplate(template)),
      ...matching.filter(isBasicCareTemplate),
    ];
  }

  private async loadWeatherContext(
    provinceCode: string,
    communeCode: string,
    now: Date,
  ): Promise<{
    weather: Record<string, unknown>;
    forecast: CareForecastDay[];
  }> {
    const snapshot = await this.prisma.weatherSnapshot.findFirst({
      where: {
        provinceCode: provinceCode.trim().toUpperCase(),
        communeCode: communeCode.trim().toUpperCase(),
        latitude: null,
        longitude: null,
        validUntil: { gt: now },
      },
      orderBy: { fetchedAt: 'desc' },
    });
    if (!snapshot) {
      return {
        weather: {
          available: false,
          reason: 'WEATHER_SNAPSHOT_UNAVAILABLE',
        },
        forecast: [],
      };
    }
    const forecast = parseDailyForecast(snapshot.daily);
    const current = asRecord(snapshot.current);
    const weather = {
      available: true,
      snapshotId: snapshot.id,
      observedAt: snapshot.observedAt.toISOString(),
      validFrom: snapshot.validFrom.toISOString(),
      validUntil: snapshot.validUntil.toISOString(),
      source: snapshot.source,
      current: {
        ...(typeof current.temperature_2m === 'number'
          ? { temperature_2m: current.temperature_2m }
          : {}),
        ...(typeof current.relative_humidity_2m === 'number'
          ? { relative_humidity_2m: current.relative_humidity_2m }
          : {}),
        ...(typeof current.precipitation === 'number'
          ? { precipitation: current.precipitation }
          : {}),
        ...(typeof current.wind_speed_10m === 'number'
          ? { wind_speed_10m: current.wind_speed_10m }
          : {}),
      },
      forecast: forecast.slice(0, 10),
    };
    return { weather, forecast };
  }

  private buildContextSnapshot(input: {
    template: CareTemplate | null;
    unit: ProductionUnit & { site: Site };
    startDate: string;
    weather: Record<string, unknown>;
    plantingSkipped: boolean;
  }): CarePlanContextDto {
    return {
      policyVersion: CARE_POLICY_VERSION,
      templateId: input.template?.id ?? '',
      templateVersion: input.template?.version ?? 0,
      ...(input.template?.code ? { templateCode: input.template.code } : {}),
      startDate: input.startDate,
      unit: {
        id: input.unit.id,
        speciesId: input.unit.speciesId,
        speciesLabel: input.unit.speciesLabel,
        siteId: input.unit.siteId,
        siteName: input.unit.site.name,
      },
      weather: input.weather,
      plantingSkipped: input.plantingSkipped,
    };
  }

  private async gardenNote(
    db: PrismaService | Prisma.TransactionClient,
    farmId: string,
  ): Promise<string | undefined> {
    const farm = await db.farm.findUnique({ where: { id: farmId } });
    return farm ? gardenNoteOf(farm) : undefined;
  }

  /** Moving the first day of a crop already in the ground would fake its age. */
  private async assertNotPlantedYet(
    db: PrismaService | Prisma.TransactionClient,
    householdId: string,
    unit: { id: string; startDate: Date },
  ): Promise<void> {
    const start = toVietnamDateString(unit.startDate);
    if (await this.hasPlantingOnStartDate(db, householdId, unit.id, start)) {
      throw unprocessable(
        'CROP_ALREADY_PLANTED',
        `Cây đã trồng ngày ${displayDate(start)} nên lịch tính từ ngày đó. Nếu ngày trồng sai, bạn sửa trong hồ sơ trước.`,
      );
    }
  }

  private async hasPlantingOnStartDate(
    db: PrismaService | Prisma.TransactionClient,
    householdId: string,
    unitId: string,
    startDate: string,
  ): Promise<boolean> {
    const range = vietnamDayRangeUtc(startDate);
    const count = await db.eventLog.count({
      where: {
        householdId,
        unitId,
        eventType: 'PLANTING',
        occurredAt: { gte: range.start, lt: range.end },
      },
    });
    return count > 0;
  }
}

function careEventSummary(
  event: {
    id: string;
    eventType: string;
    occurredAt: Date;
    unitId: string | null;
    siteId: string | null;
  } | null,
  fallbackUnitId: string,
) {
  if (!event) return null;
  return {
    id: event.id,
    eventId: event.id,
    eventType: event.eventType,
    occurredAt: event.occurredAt,
    unitId: event.unitId ?? fallbackUnitId,
    siteId: event.siteId,
  };
}

function collectForecast(
  payloadContext: Record<string, unknown>,
): CareForecastDay[] {
  const weather = asRecord(payloadContext.weather);
  return parseDailyForecast(weather.forecast);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw badRequest(
      'INVALID_CARE_PLAN_DRAFT',
      `Bản nháp kế hoạch chăm sóc thiếu ${field}.`,
      { field },
    );
  }
  return value.trim();
}

function requirePositiveInt(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw badRequest(
      'INVALID_CARE_PLAN_DRAFT',
      `Bản nháp kế hoạch chăm sóc thiếu ${field}.`,
      { field },
    );
  }
  return value;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
