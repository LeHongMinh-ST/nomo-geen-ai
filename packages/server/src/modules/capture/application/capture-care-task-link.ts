import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import { displayDate } from '../../../shared/text/display-date.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import {
  addDaysToDateString,
  toVietnamDateString,
} from '../../../shared/time/vietnam-time.js';
import type { OpenCareTask } from '../../care-planning/application/care-planning.service.js';

/** Which scheduled work a journal entry finishes. */
const TASK_TYPES: Record<string, string[]> = {
  watering: ['watering'],
  weeding: ['weeding'],
  pruning: ['pruning'],
  manual_pest_removal: ['manual_pest_removal'],
  observation: ['check', 'observation'],
  feeding: ['feeding'],
  weighing: ['weighing'],
  water_quality_check: ['water_quality_check'],
  fertilizing: ['fertilize'],
  pesticide_application: ['spray'],
  vaccination: ['vaccination'],
  harvest: ['harvest'],
};

interface TaskOption {
  id: string;
  title: string;
  dueDate: string;
}

const HARVEST_EARLY_DAYS = 7;

const LINKABLE = [
  'log_care_event',
  'record_input_application',
  'record_harvest',
];

export function taskTypesForEvent(eventType: unknown): string[] {
  return TASK_TYPES[String(eventType ?? '').toLowerCase()] ?? [];
}

export function canLinkCareTasks(draft: CaptureDraftInput): boolean {
  return (
    draft.entityType === 'EVENT_LOG' &&
    LINKABLE.includes(String(draft.payload.intent)) &&
    typeof draft.payload.unitId === 'string' &&
    taskTypesForEvent(draft.payload.eventType).length > 0
  );
}

/**
 * Ties "đã tưới cải" to the watering already due for that crop. One match is
 * linked, several are asked about, work due later is left alone. A harvest may
 * end its task a week early; an early picking leaves the main harvest open.
 */
export function linkCareTasks(
  drafts: CaptureDraftInput[],
  tasks: OpenCareTask[],
): void {
  const taken = new Set<string>();
  for (const draft of drafts.filter(canLinkCareTasks)) {
    const { payload } = draft;
    // Opened from a task on screen: that task is already the answer.
    if (typeof payload.careTaskId === 'string') continue;
    const at = new Date(String(payload.occurredAt ?? payload.appliedAt ?? ''));
    const day = toVietnamDateString(
      Number.isNaN(at.getTime()) ? new Date() : at,
    );
    const isHarvest = payload.eventType === 'harvest';
    const matches = tasks.filter(
      (task) =>
        !taken.has(task.id) &&
        task.unitId === payload.unitId &&
        taskTypesForEvent(payload.eventType).includes(task.taskType) &&
        task.dueDate <=
          (isHarvest ? addDaysToDateString(day, HARVEST_EARLY_DAYS) : day),
    );
    const options: TaskOption[] = (
      isHarvest ? matches.slice(0, 1) : matches
    ).map(({ id, title, dueDate }) => ({ id, title, dueDate }));
    const chosen = Array.isArray(payload.careTaskIds)
      ? payload.careTaskIds.filter((id) =>
          options.some((option) => option.id === id),
        )
      : [];
    delete payload.careTaskOptions;
    if (payload.careTaskChoice === 'none') {
      payload.careTaskIds = [];
    } else if (options.length === 1) {
      payload.careTaskIds = [options[0]?.id];
    } else if (payload.careTaskChoice === 'chosen' && chosen.length > 0) {
      payload.careTaskIds = chosen;
    } else {
      delete payload.careTaskIds;
      delete payload.careTaskChoice;
      if (options.length > 1) payload.careTaskOptions = options;
    }
    for (const id of asIds(payload.careTaskIds)) taken.add(id);
    const linked = options.filter((option) =>
      asIds(payload.careTaskIds).includes(option.id),
    );
    if (linked.length > 0) {
      payload.careTaskLabel = linked
        .map((task) => `${task.title} (${displayDate(task.dueDate)})`)
        .join(', ');
    } else {
      delete payload.careTaskLabel;
    }
  }
}

export function asIds(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function pendingOf(drafts: CaptureDraftInput[]) {
  const draft = drafts.find((item) =>
    Array.isArray(item.payload.careTaskOptions),
  );
  return draft
    ? { draft, options: draft.payload.careTaskOptions as TaskOption[] }
    : null;
}

export function careTaskLinkOptions(
  drafts: CaptureDraftInput[],
  today: string,
): Array<{ value: string; label: string }> {
  const pending = pendingOf(drafts);
  if (!pending) return [];
  return [
    { value: 'care_task_all', label: `Cả ${pending.options.length} việc` },
    ...pending.options.slice(-3).map((task) => ({
      value: task.id,
      label:
        task.dueDate === today
          ? `${task.title} hôm nay`
          : `${task.title} ${displayDate(task.dueDate).slice(0, 5)}`,
    })),
    { value: 'care_task_none', label: 'Chỉ ghi nhật ký' },
  ];
}

export function applyCareTaskChoice(
  drafts: CaptureDraftInput[],
  answer: string,
  today: string,
): boolean {
  const pending = pendingOf(drafts);
  if (!pending) return false;
  const { draft, options } = pending;
  const text = normalizeText(answer);
  const choose = (ids: string[]) => {
    delete draft.payload.careTaskOptions;
    draft.payload.careTaskChoice = ids.length > 0 ? 'chosen' : 'none';
    draft.payload.careTaskIds = ids;
    return true;
  };
  const byLabel = careTaskLinkOptions(drafts, today).find(
    (option) =>
      option.value === answer.trim() || normalizeText(option.label) === text,
  )?.value;
  if (
    byLabel === 'care_task_none' ||
    /\b(?:chi ghi|khong viec nao|khong tinh)\b/.test(text)
  ) {
    return choose([]);
  }
  if (byLabel === 'care_task_all' || /\b(?:ca|tat ca|het)\b/.test(text)) {
    return choose(options.map((option) => option.id));
  }
  const day = /\bhom nay\b/.test(text)
    ? today
    : /\bhom qua\b/.test(text)
      ? addDaysToDateString(today, -1)
      : null;
  const spokenDay = /\b(\d{1,2})(?:\s*\/\s*|\s+thang\s+)(\d{1,2})\b/.exec(text);
  const picked = options.filter(
    (option) =>
      option.id === byLabel ||
      option.dueDate === day ||
      (spokenDay !== null &&
        option.dueDate.slice(5) ===
          `${spokenDay[2]?.padStart(2, '0')}-${spokenDay[1]?.padStart(2, '0')}`),
  );
  return picked.length > 0 ? choose(picked.map((option) => option.id)) : false;
}
