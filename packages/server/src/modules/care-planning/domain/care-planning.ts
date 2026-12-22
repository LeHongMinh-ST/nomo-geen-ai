import type { EventType, ProductionDomain } from '@prisma/client';
import { normalizeText } from '../../../shared/text/text.util.js';
import {
  addDaysToDateString,
  isValidTimeString,
} from '../../../shared/time/vietnam-time.js';

export const CARE_POLICY_VERSION = 'care.mvp1.v1';
export const HEAVY_RAIN_MM = 20;

export interface CareTemplateTaskDef {
  taskType: string;
  offsetDays: number;
  title: string;
  dueTime?: string;
  safetyRequired: boolean;
  instructions?: string;
}

export interface CareTemplateStageDef {
  name?: string;
  tasks: CareTemplateTaskDef[];
}

export interface CareTemplateScope {
  speciesIds: string[];
  speciesLabels: string[];
  regionCodes: string[];
  seasons: string[];
}

export interface CareForecastDay {
  date: string;
  precipitationMm: number;
}

export interface GeneratedCareTask {
  title: string;
  taskType: string;
  dueDate: string;
  dueTime?: string;
  safetyRequired: boolean;
  instructions?: string;
  /** Growth stage of the template this task belongs to. */
  stage?: string;
}

export interface CareTaskActionState {
  action: 'NONE' | 'COMPLETE' | 'SAFETY_FLOW';
  canComplete: boolean;
  canSkip: boolean;
  canReschedule: boolean;
  safetyFlowRequired: boolean;
  safetyFlowIntent: 'record_input_application' | null;
}

const TASK_EVENT_TYPES: Record<string, EventType> = {
  planting: 'PLANTING',
  sowing: 'PLANTING',
  watering: 'WATERING',
  weeding: 'WEEDING',
  pruning: 'PRUNING',
  manual_pest_removal: 'MANUAL_PEST_REMOVAL',
  observation: 'OBSERVATION',
  check: 'OBSERVATION',
  fertilize: 'FERTILIZING',
  spray: 'PESTICIDE_APPLICATION',
  harvest: 'HARVEST',
  feeding: 'FEEDING',
  vaccination: 'VACCINATION',
  weighing: 'WEIGHING',
  egg_collection: 'EGG_COLLECTION',
  water_quality_check: 'WATER_QUALITY_CHECK',
};

const PLANTING_TASK_TYPES: Record<string, true> = {
  planting: true,
  sowing: true,
};

const PRE_ACTION_TASK_TYPES: Record<string, true> = {
  fertilize: true,
  spray: true,
  inject: true,
};

export function isPreActionCareTaskType(taskType: string): boolean {
  return PRE_ACTION_TASK_TYPES[taskType.trim().toLowerCase()] === true;
}

export function isPreHarvestCareTaskType(taskType: string): boolean {
  return taskType.trim().toLowerCase() === 'harvest';
}

export function eventTypeForCareTask(taskType: string): EventType {
  return TASK_EVENT_TYPES[taskType.toLowerCase()] ?? 'OBSERVATION';
}

type VietnamSeason = 'mua_mua' | 'mua_kho';

function vietnamSeason(month: number): VietnamSeason {
  return month >= 4 && month <= 10 ? 'mua_mua' : 'mua_kho';
}

export function isPlantingTask(task: {
  taskType: string;
  offsetDays?: number;
  dueDate?: string;
}): boolean {
  if (!PLANTING_TASK_TYPES[task.taskType.toLowerCase()]) return false;
  if (typeof task.offsetDays === 'number') return task.offsetDays === 0;
  return task.dueDate !== undefined;
}

export function parseCareTemplate(template: {
  scope?: unknown;
  stages?: unknown;
}): { scope: CareTemplateScope; stages: CareTemplateStageDef[] } {
  return {
    scope: parseCareTemplateScope(template.scope),
    stages: parseCareTemplateStages(template.stages),
  };
}

export function careTemplateMatchesUnit(
  template: {
    name: string;
    code: string;
    scope: unknown;
    domain?: ProductionDomain | null;
  },
  unit: {
    speciesId?: string | null;
    speciesLabel?: string | null;
    domain?: ProductionDomain | null;
  },
): boolean {
  if (template.domain && unit.domain && template.domain !== unit.domain) {
    return false;
  }
  return templateScopeMatchesUnit(
    {
      name: template.name,
      code: template.code,
      scope: parseCareTemplateScope(template.scope),
    },
    unit,
  );
}

export function careTemplateMatchesLocation(
  template: { scope: unknown },
  input: { provinceCode?: string | null; month: number },
): boolean {
  return templateScopeMatchesLocation(
    parseCareTemplateScope(template.scope),
    input,
  );
}

export function careTemplateMatches(
  template: {
    name: string;
    code: string;
    scope: unknown;
    domain?: ProductionDomain | null;
  },
  input: {
    unit?: {
      speciesId?: string | null;
      speciesLabel?: string | null;
      domain?: ProductionDomain | null;
    };
    provinceCode?: string | null;
    month?: number;
  },
): boolean {
  if (input.unit && !careTemplateMatchesUnit(template, input.unit)) {
    return false;
  }
  if (input.month !== undefined) {
    return careTemplateMatchesLocation(template, {
      provinceCode: input.provinceCode,
      month: input.month,
    });
  }
  return true;
}

export function parseCareTemplateScope(raw: unknown): CareTemplateScope {
  const obj = asRecord(raw);
  return {
    speciesIds: stringArray(obj.speciesIds),
    speciesLabels: stringArray(obj.speciesLabels),
    regionCodes: stringArray(obj.regionCodes).map((code) => code.toUpperCase()),
    seasons: stringArray(obj.seasons).map((season) => season.toLowerCase()),
  };
}

export function parseCareTemplateStages(raw: unknown): CareTemplateStageDef[] {
  if (!Array.isArray(raw)) return [];
  const stages: CareTemplateStageDef[] = [];
  for (const rawStage of raw) {
    const stage = asRecord(rawStage);
    const rawTasks = Array.isArray(stage.tasks) ? stage.tasks : [];
    const tasks: CareTemplateTaskDef[] = [];
    for (const rawTask of rawTasks) {
      const task = asRecord(rawTask);
      const title = typeof task.title === 'string' ? task.title.trim() : '';
      const taskType =
        typeof task.taskType === 'string' ? task.taskType.trim() : '';
      const offsetDays = task.offsetDays;
      if (
        !title ||
        !taskType ||
        typeof offsetDays !== 'number' ||
        !Number.isInteger(offsetDays) ||
        offsetDays < 0
      ) {
        continue;
      }
      const dueTime = isValidTimeString(task.dueTime)
        ? task.dueTime
        : undefined;
      const instructions =
        typeof task.instructions === 'string' && task.instructions.trim()
          ? task.instructions.trim()
          : undefined;
      tasks.push({
        taskType,
        offsetDays,
        title,
        ...(dueTime ? { dueTime } : {}),
        safetyRequired: task.safetyRequired === true,
        ...(instructions ? { instructions } : {}),
      });
    }
    if (tasks.length > 0) {
      stages.push({
        ...(typeof stage.name === 'string' && stage.name.trim()
          ? { name: stage.name.trim() }
          : {}),
        tasks,
      });
    }
  }
  return stages;
}

export function templateScopeMatchesUnit(
  template: {
    name: string;
    code: string;
    scope: CareTemplateScope;
  },
  unit: { speciesId?: string | null; speciesLabel?: string | null },
): boolean {
  const speciesId = unit.speciesId?.trim();
  if (speciesId && template.scope.speciesIds.includes(speciesId)) return true;
  const label = normalizeText(unit.speciesLabel ?? '');
  if (!label) return false;
  const candidates = [
    template.name,
    ...template.scope.speciesLabels,
    template.code.replace(/[._-]+/g, ' '),
  ];
  return candidates.some((candidate) => {
    const normalized = normalizeText(candidate);
    return normalized.length >= 2 && label.includes(normalized);
  });
}

export function templateScopeMatchesLocation(
  scope: CareTemplateScope,
  input: { provinceCode?: string | null; month: number },
): boolean {
  if (scope.regionCodes.length > 0) {
    const province = input.provinceCode?.trim().toUpperCase();
    if (!province || !scope.regionCodes.includes(province)) return false;
  }
  if (scope.seasons.length > 0) {
    const season = vietnamSeason(input.month);
    if (!scope.seasons.includes('all') && !scope.seasons.includes(season)) {
      return false;
    }
  }
  return true;
}

/** Soil and past inputs matter when planting and when feeding the soil. */
const GARDEN_NOTE_TASKS: Record<string, true> = {
  planting: true,
  sowing: true,
  fertilize: true,
};

/** What the garden's profile says, so the tasks are read against this garden. */
export function gardenNoteOf(farm: {
  soilType?: string | null;
  soilNotes?: string | null;
  baselineInputNote?: string | null;
  waterSource?: string | null;
}): string | undefined {
  const facts = [
    farm.soilType,
    farm.soilNotes,
    farm.baselineInputNote,
    farm.waterSource ? `nước tưới: ${farm.waterSource}` : null,
  ].filter((fact): fact is string => Boolean(fact?.trim()));
  return facts.length > 0
    ? `Vườn đã ghi: ${facts.join('; ').slice(0, 500)}.`
    : undefined;
}

/**
 * Deterministic task generation from an APPROVED template, unit start date
 * (Vietnam business date) and optional weather forecast. Never moves dates
 * automatically; heavy-rain watering tasks only get a deterministic note.
 */
export function generateCareTasks(input: {
  stages: CareTemplateStageDef[];
  startDate: string;
  existingPlantingOnStart: boolean;
  forecast?: CareForecastDay[];
  gardenNote?: string;
}): { tasks: GeneratedCareTask[]; warnings: string[] } {
  const forecastByDate = new Map(
    (input.forecast ?? []).map((day) => [day.date, day.precipitationMm]),
  );
  const tasks: Array<GeneratedCareTask & { order: number }> = [];
  const warnings = new Set<string>();
  let order = 0;
  for (const stage of input.stages) {
    for (const task of stage.tasks) {
      const dueDate = addDaysToDateString(input.startDate, task.offsetDays);
      if (
        input.existingPlantingOnStart &&
        isPlantingTask({ taskType: task.taskType, offsetDays: task.offsetDays })
      ) {
        continue;
      }
      let instructions = task.instructions;
      if (input.gardenNote && GARDEN_NOTE_TASKS[task.taskType]) {
        instructions = [instructions, input.gardenNote]
          .filter(Boolean)
          .join(' ');
      }
      const precipitation = forecastByDate.get(dueDate);
      if (
        task.taskType === 'watering' &&
        precipitation !== undefined &&
        precipitation >= HEAVY_RAIN_MM
      ) {
        const note = `Dự báo mưa lớn ${precipitation} mm ngày ${dueDate}; kiểm tra độ ẩm trước khi tưới.`;
        warnings.add(note);
        instructions = instructions ? `${instructions} ${note}` : note;
      }
      tasks.push({
        title: task.title,
        taskType: task.taskType,
        dueDate,
        ...(task.dueTime ? { dueTime: task.dueTime } : {}),
        safetyRequired: task.safetyRequired,
        ...(instructions ? { instructions } : {}),
        ...(stage.name ? { stage: stage.name } : {}),
        order: order++,
      });
    }
  }
  tasks.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    const aTime = a.dueTime ?? '99:99';
    const bTime = b.dueTime ?? '99:99';
    if (aTime !== bTime) return aTime < bTime ? -1 : 1;
    return a.order - b.order;
  });
  return {
    tasks: tasks.map(({ order: _order, ...task }) => task),
    warnings: [...warnings],
  };
}

export function generateCareTasksForTemplate(input: {
  template: { scope?: unknown; stages?: unknown };
  startDate: string;
  existingPlantingOnStart: boolean;
  forecast?: CareForecastDay[];
  gardenNote?: string;
}): ReturnType<typeof generateCareTasks> {
  return generateCareTasks({
    stages: parseCareTemplate(input.template).stages,
    startDate: input.startDate,
    existingPlantingOnStart: input.existingPlantingOnStart,
    forecast: input.forecast,
    gardenNote: input.gardenNote,
  });
}

export function careTaskActions(
  status: string,
  safetyRequired: boolean,
): CareTaskActionState {
  const open = status === 'PENDING' || status === 'OVERDUE';
  const safetyFlowRequired = open && safetyRequired;
  return {
    action: !open ? 'NONE' : safetyRequired ? 'SAFETY_FLOW' : 'COMPLETE',
    canComplete: open && !safetyRequired,
    canSkip: open,
    canReschedule: open,
    safetyFlowRequired,
    safetyFlowIntent: safetyRequired ? 'record_input_application' : null,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
