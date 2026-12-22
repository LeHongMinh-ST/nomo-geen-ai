import { addDaysToDateString } from '../../../shared/time/vietnam-time.js';
import {
  type CareTemplateStageDef,
  isPreHarvestCareTaskType,
} from './care-planning.js';

export function daysBetweenDateStrings(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

export interface GrowthView {
  /** Always an estimate: counted from the start day and the approved template. */
  estimated: true;
  ageDays: number;
  stages: Array<{ label: string; startDay: number }>;
  stageIndex: number;
  expectedHarvestDate: string | null;
}

const HARVEST_STAGE = 'Đến kỳ thu hoạch';

export function growthOf(input: {
  stages: CareTemplateStageDef[];
  startDate: string;
  today: string;
  /** The harvest day in the household's own schedule, which it may have moved. */
  plannedHarvestDate?: string;
}): GrowthView | null {
  const ageDays = daysBetweenDateStrings(input.startDate, input.today);
  if (input.stages.length === 0 || ageDays < 0) return null;
  const stages = input.stages
    .map((stage, index) => ({
      label: stage.name ?? `Giai đoạn ${index + 1}`,
      startDay:
        index === 0
          ? 0
          : Math.min(...stage.tasks.map((task) => task.offsetDays)),
    }))
    .sort((a, b) => a.startDay - b.startDay);
  const harvestOffsets = input.stages
    .flatMap((stage) => stage.tasks)
    .filter((task) => isPreHarvestCareTaskType(task.taskType))
    .map((task) => task.offsetDays);
  const harvestDay = input.plannedHarvestDate
    ? daysBetweenDateStrings(input.startDate, input.plannedHarvestDate)
    : harvestOffsets.length > 0
      ? Math.min(...harvestOffsets)
      : null;
  if (harvestDay !== null) {
    stages.push({ label: HARVEST_STAGE, startDay: harvestDay });
  }
  return {
    estimated: true,
    ageDays,
    stages,
    stageIndex: Math.max(
      0,
      stages.findLastIndex((stage) => stage.startDay <= ageDays),
    ),
    expectedHarvestDate:
      harvestDay === null
        ? null
        : addDaysToDateString(input.startDate, harvestDay),
  };
}
