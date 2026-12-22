import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import { badRequest } from '../../../../shared/errors/domain-error.js';
import { displayDate } from '../../../../shared/text/display-date.js';
import {
  careTaskTypesFromText,
  detectEditIntent,
  type EditIntent,
  editScope,
  isEditIntent,
  namesSomethingElse,
  parseRescheduleRequest,
  parseUnitUpdateRequest,
  parseVietnameseDate,
  parseVietnameseTime,
} from '../../../../shared/text/edit-command.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../../shared/text/unit-match.js';
import { addDaysToDateString } from '../../../../shared/time/vietnam-time.js';
import type { OpenCareTask } from '../../../care-planning/application/care-planning.service.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import type { CaptureUnitContext } from './capture-build-context.js';

type Units = CaptureUnitContext[];

export interface EditDraftInput {
  text: string;
  source: FieldProvenance['source'];
  units: Units;
  tasks: OpenCareTask[];
  today: string;
  /** Unit of the screen the user is on; words in the sentence win over it. */
  contextUnitId?: string;
  /** Structured values from the model, used only when the text parser is unsure. */
  slots?: Record<string, unknown>;
  /** Province of the farm, for units such as sào. */
  areaRegion?: string;
}

export function isEditDraft(draft: CaptureDraftInput): boolean {
  return isEditIntent(draft.payload.intent);
}

export function openTaskOptions(
  tasks: OpenCareTask[],
): Array<{ value: string; label: string }> {
  // One entry per unit and kind of work: only the next occurrence moves.
  const next = new Map<string, OpenCareTask>();
  for (const task of tasks) {
    const key = `${task.unitId}:${task.title}`;
    if (!next.has(key)) next.set(key, task);
  }
  return [...next.values()].slice(0, 6).map((task) => ({
    value: task.id,
    label: `${task.title} · ${displayDate(task.dueDate)} · ${task.speciesLabel}`,
  }));
}

function matchUnit(units: Units, text: string) {
  const active = units.filter((unit) => (unit.status ?? 'ACTIVE') === 'ACTIVE');
  return matchCareUnitByText(active, text) ?? matchCareUnitByText(units, text);
}

/** The task to move, or null when the user still has to choose. */
function findTask(
  input: EditDraftInput,
  type: string | undefined,
  unitId: string | undefined,
  fromDate: string | undefined,
): OpenCareTask | null {
  const { tasks, text } = input;
  const chosen = openTaskOptions(tasks).find(
    (option) => option.value === text || option.label === text,
  );
  if (chosen) return tasks.find((task) => task.id === chosen.value) ?? null;
  const normalized = normalizeText(text);
  let candidates = unitId
    ? tasks.filter((task) => task.unitId === unitId)
    : tasks;
  const titles = candidates
    .map((task) => normalizeText(task.title))
    .filter((title) => normalized.includes(title))
    .sort((left, right) => right.length - left.length);
  if (titles[0]) {
    candidates = candidates.filter(
      (task) => normalizeText(task.title) === titles[0],
    );
  } else if (type) {
    candidates = candidates.filter((task) => task.taskType === type);
  }
  if (fromDate) {
    candidates = candidates.filter((task) => task.dueDate === fromDate);
  }
  const first = candidates[0];
  if (!first) return null;
  // The next occurrence is a safe reading only within one kind of work on one
  // unit; anything wider is the user's choice to make.
  const sameKind = candidates.every(
    (task) => task.unitId === first.unitId && task.taskType === first.taskType,
  );
  return sameKind ? first : null;
}

function isTaskNamed({ tasks, text }: EditDraftInput): boolean {
  const normalized = normalizeText(text);
  return (
    tasks.some((task) => task.id === text) ||
    tasks.some((task) => normalized.includes(normalizeText(task.title)))
  );
}

function setField(
  draft: CaptureDraftInput,
  path: string,
  value: unknown,
  source: FieldProvenance['source'],
  rawValue?: string,
): void {
  draft.payload[path] = value;
  draft.fieldProvenance = [
    ...draft.fieldProvenance.filter((entry) => entry.path !== path),
    {
      path,
      value,
      source,
      status: source === 'context' ? 'auto' : 'confirmed',
      ...(rawValue ? { rawValue } : {}),
    },
  ];
}

function emptyDraft(
  entityType: 'CARE_PLAN' | 'PRODUCTION_UNIT',
  intent: string,
): CaptureDraftInput {
  return {
    operation: 'UPDATE',
    entityType,
    payload: { intent },
    fieldProvenance: [],
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
}

function fillReschedule(
  draft: CaptureDraftInput,
  input: EditDraftInput,
  type?: string,
): void {
  const { source, text, today } = input;
  const request = parseRescheduleRequest(text, today);
  // Keep what was already said ("dời lịch tưới") while asking for the rest.
  const { wantedType, wantedUnitId } = draft.payload;
  const unitId =
    matchUnit(input.units, text)?.id ??
    (typeof wantedUnitId === 'string' ? wantedUnitId : input.contextUnitId);
  const kind =
    type ?? (typeof wantedType === 'string' ? wantedType : undefined);
  const task =
    !unitId &&
    !draft.targetId &&
    !isTaskNamed(input) &&
    namesSomethingElse(text)
      ? null
      : findTask(input, kind, unitId, request.fromDate);
  if (!task && !draft.targetId) {
    if (kind) draft.payload.wantedType = kind;
    if (unitId) draft.payload.wantedUnitId = unitId;
  }
  if (task) {
    delete draft.payload.wantedType;
    delete draft.payload.wantedUnitId;
    draft.targetId = task.id;
    draft.baseVersion = task.version;
    setField(draft, 'title', task.title, 'context');
    setField(draft, 'speciesLabel', task.speciesLabel, 'context');
    // A species label is never taken from context for new plantings; here it
    // only names the plant whose task moves, so it carries no provenance.
    draft.fieldProvenance = draft.fieldProvenance.filter(
      (entry) => entry.path !== 'speciesLabel',
    );
    setField(draft, 'currentDueDate', task.dueDate, 'context');
  }
  if (request.dueTime)
    setField(draft, 'dueTime', request.dueTime, source, text);
  if (request.shiftDays) draft.payload.shiftDays = request.shiftDays;
  const current = draft.payload.currentDueDate;
  let dueDate = request.dueDate;
  if (!dueDate && typeof current === 'string') {
    if (typeof draft.payload.shiftDays === 'number') {
      dueDate = addDaysToDateString(current, draft.payload.shiftDays);
      delete draft.payload.shiftDays;
    } else if (request.dueTime && !draft.payload.dueDate) {
      dueDate = current;
    }
  }
  // A past day cannot be planned; leaving it empty makes the assistant ask.
  if (dueDate && dueDate >= today) {
    delete draft.payload.shiftDays;
    setField(draft, 'dueDate', dueDate, source, text);
  }
}

function numberSlot(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function fillUnitUpdate(draft: CaptureDraftInput, input: EditDraftInput): void {
  const { source, text, units, slots = {} } = input;
  const request = parseUnitUpdateRequest(text, input.areaRegion);
  const active = units.filter((unit) => (unit.status ?? 'ACTIVE') === 'ACTIVE');
  const unit =
    matchUnit(units, text) ??
    (draft.targetId
      ? undefined
      : (units.find((item) => item.id === input.contextUnitId) ??
        (active.length === 1 && !namesSomethingElse(text)
          ? active[0]
          : undefined)));
  if (unit) {
    draft.targetId = unit.id;
    setField(
      draft,
      'unitLabel',
      `${unit.speciesLabel} - ${unit.site.name}`,
      'context',
    );
  }
  const area = request.areaM2 ?? numberSlot(slots.areaM2);
  if (area) setField(draft, 'areaM2', area, source, text);
  if (request.status) setField(draft, 'status', request.status, source, text);
  const count =
    request.count ??
    numberSlot(slots.plantCount) ??
    numberSlot(slots.stockCount) ??
    numberSlot(draft.payload.count);
  if (count) {
    const domain = units.find((item) => item.id === draft.targetId)?.domain;
    if (domain) {
      delete draft.payload.count;
      const path = domain === 'CROP' ? 'plantCount' : 'stockCount';
      delete draft.payload[path === 'plantCount' ? 'stockCount' : 'plantCount'];
      setField(draft, path, count, source, text);
    } else {
      // The unit's domain decides the column; keep the number until it is known.
      draft.payload.count = count;
    }
  }
}

export function buildEditDrafts(
  intent: EditIntent,
  original: EditDraftInput,
): CaptureDraftInput[] {
  // "…, hôm nay đã bón phân" belongs to another item, not to this command.
  const input = { ...original, text: editScope(original.text, intent) };
  if (intent === 'update_production_unit') {
    const draft = emptyDraft('PRODUCTION_UNIT', intent);
    fillUnitUpdate(draft, input);
    return [draft];
  }
  const types = careTaskTypesFromText(input.text);
  return (types.length > 0 ? types : [undefined]).map((type) => {
    const draft = emptyDraft('CARE_PLAN', intent);
    fillReschedule(draft, input, type);
    return draft;
  });
}

/** Applies a clarification reply or spoken correction to open edit drafts. */
export function applyEditReply(
  drafts: CaptureDraftInput[],
  input: EditDraftInput,
): boolean {
  const snapshot = () =>
    JSON.stringify(drafts.map((draft) => [draft.targetId, draft.payload]));
  const before = snapshot();
  // A second full command ("dời bón phân sang 30/12") adds to the first one;
  // it only replaces the draft that already points at the same record.
  const command = detectEditIntent(input.text);
  const complete = (items: CaptureDraftInput[]) =>
    items.every((draft) => refreshMissingRequired([draft]).length === 0);
  if (command && complete(drafts)) {
    const fresh = buildEditDrafts(command, input);
    if (complete(fresh)) {
      for (const draft of fresh) {
        const same = drafts.find((item) => item.targetId === draft.targetId);
        if (!same) drafts.push(draft);
        else
          for (const entry of draft.fieldProvenance)
            setField(same, entry.path, entry.value, entry.source, input.text);
      }
      return snapshot() !== before;
    }
  }
  const [type] = careTaskTypesFromText(input.text);
  for (const draft of drafts.filter(isEditDraft)) {
    if (draft.payload.intent === 'update_production_unit') {
      fillUnitUpdate(draft, input);
      continue;
    }
    const names =
      !draft.targetId ||
      type !== undefined ||
      matchUnit(input.units, input.text) !== null;
    fillReschedule(draft, names ? input : { ...input, tasks: [] }, type);
  }
  return snapshot() !== before;
}

const UNIT_NUMBER_FIELDS = ['areaM2', 'plantCount', 'stockCount'];

/** Field edits made on the confirmation card. */
export function correctEditField(
  draft: CaptureDraftInput,
  path: string,
  value: unknown,
  source: FieldProvenance['source'],
  today: string,
): void {
  const text = String(value ?? '').trim();
  if (draft.payload.intent === 'reschedule_care_task') {
    if (path === 'dueDate') {
      const date = parseVietnameseDate(text, today);
      if (!date || date < today) {
        throw badRequest(
          'INVALID_DUE_DATE',
          'Ngày mới cần từ hôm nay trở đi, ví dụ 25/12/2026.',
        );
      }
      setField(draft, 'dueDate', date, source, text);
      return;
    }
    if (path === 'dueTime') {
      const time = parseVietnameseTime(text);
      if (!time) {
        throw badRequest('INVALID_DUE_TIME', 'Giờ cần theo định dạng HH:MM.');
      }
      setField(draft, 'dueTime', time, source, text);
      return;
    }
  } else if (UNIT_NUMBER_FIELDS.includes(path)) {
    const number = typeof value === 'number' ? value : Number.NaN;
    if (
      !Number.isFinite(number) ||
      number <= 0 ||
      (path !== 'areaM2' && !Number.isInteger(number))
    ) {
      throw badRequest('INVALID_UNIT_FIELD', 'Giá trị phải là số lớn hơn 0.');
    }
    setField(draft, path, number, source);
    return;
  }
  throw badRequest(
    'FIELD_NOT_EDITABLE',
    'Không thể sửa trường này trên thẻ xác nhận.',
    { path },
  );
}
