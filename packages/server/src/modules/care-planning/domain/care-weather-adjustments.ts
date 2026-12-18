import type { WeatherSeverity } from '@prisma/client';
import type {
  WeatherImpact,
  WeatherImpactSignalType,
} from '../../weather/domain/weather-impact.js';

export type CareAdjustmentAction = 'DELAY' | 'SKIP' | 'ADJUST_CONTENT';

export interface CareAdjustmentTaskInput {
  taskId: string;
  planId: string;
  unitId: string;
  title: string;
  taskType: string;
  dueDate: string;
  dueTime?: string | null;
  status: string;
}

export interface CareWeatherSuggestion {
  taskId: string;
  planId: string;
  unitId: string;
  title: string;
  taskType: string;
  dueDate: string;
  dueTime: string | null;
  action: CareAdjustmentAction;
  impactCode: string;
  impactSeverity: WeatherSeverity;
  signal: WeatherImpactSignalType;
  description: string;
  recommendation: string;
  policyVersion: string;
  proposalOnly: true;
}

const SEVERITY_RANK: Record<WeatherSeverity, number> = {
  INFO: 0,
  WATCH: 1,
  WARNING: 2,
  SEVERE: 3,
};

const WATERING_TASK_TYPES: Record<string, true> = {
  watering: true,
  water: true,
};
const FERTILIZE_SPRAY_PLANT_TYPES: Record<string, true> = {
  fertilize: true,
  fertilizing: true,
  spray: true,
  spraying: true,
  planting: true,
  sowing: true,
};
const OUTDOOR_TASK_TYPES: Record<string, true> = {
  weeding: true,
  pruning: true,
  manual_pest_removal: true,
};
const CHECK_AND_CARE_TASK_TYPES: Record<string, true> = {
  check: true,
  observation: true,
  feed: true,
  feeding: true,
  vaccinate: true,
  vaccination: true,
  weigh: true,
  weighing: true,
  egg: true,
  egg_collection: true,
};

function adjustmentAction(
  taskType: string,
  signal: WeatherImpactSignalType,
): CareAdjustmentAction | null {
  const normalized = taskType.trim().toLowerCase();
  if (WATERING_TASK_TYPES[normalized]) {
    if (signal === 'HEAVY_RAIN') return 'SKIP';
    if (signal === 'HEAT') return 'ADJUST_CONTENT';
    return 'DELAY';
  }
  if (FERTILIZE_SPRAY_PLANT_TYPES[normalized]) return 'DELAY';
  if (normalized === 'harvest') {
    return signal === 'COLD' ? null : 'ADJUST_CONTENT';
  }
  if (OUTDOOR_TASK_TYPES[normalized]) {
    return signal === 'STORM' || signal === 'HEAVY_RAIN'
      ? 'DELAY'
      : 'ADJUST_CONTENT';
  }
  if (CHECK_AND_CARE_TASK_TYPES[normalized]) return 'ADJUST_CONTENT';
  return signal === 'STORM' ? 'DELAY' : null;
}

/**
 * Proposal-only mapping from deterministic weather impacts to open care
 * tasks. Never mutates tasks/plans or safety flags; callers only expose it as
 * suggestions for the user to act on through the normal care endpoints.
 */
export function suggestCareTaskAdjustments(
  tasks: CareAdjustmentTaskInput[],
  impacts: WeatherImpact[],
): CareWeatherSuggestion[] {
  const suggestions: CareWeatherSuggestion[] = [];
  for (const task of tasks) {
    if (task.status !== 'PENDING' && task.status !== 'OVERDUE') continue;
    const relevant = impacts
      .map((impact, index) => ({ impact, index }))
      .filter(
        ({ impact }) => impact.unitId === null || impact.unitId === task.unitId,
      )
      .sort((a, b) => {
        const severityDelta =
          (SEVERITY_RANK[b.impact.severity] ?? 0) -
          (SEVERITY_RANK[a.impact.severity] ?? 0);
        if (severityDelta !== 0) return severityDelta;
        const specificityDelta =
          Number(b.impact.unitId === task.unitId) -
          Number(a.impact.unitId === task.unitId);
        if (specificityDelta !== 0) return specificityDelta;
        return a.index - b.index;
      });
    for (const { impact } of relevant) {
      const action = adjustmentAction(task.taskType, impact.signal);
      if (!action) continue;
      suggestions.push({
        taskId: task.taskId,
        planId: task.planId,
        unitId: task.unitId,
        title: task.title,
        taskType: task.taskType,
        dueDate: task.dueDate,
        dueTime: task.dueTime ?? null,
        action,
        impactCode: impact.code,
        impactSeverity: impact.severity,
        signal: impact.signal,
        description: impact.description,
        recommendation: impact.recommendation,
        policyVersion: impact.policyVersion,
        proposalOnly: true,
      });
      break;
    }
  }
  return suggestions;
}
