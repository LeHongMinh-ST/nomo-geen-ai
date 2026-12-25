import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import { CARE_LABEL } from './capture.types.js';

/**
 * What a reply may change. Values never travel with a field: the server reads
 * them from the user's own words.
 */
export const DRAFT_FIELDS = [
  'unit',
  'activity',
  'date',
  'product',
  'quantity',
  'area',
  'count',
  'species',
  'outputType',
  'quality',
  'location',
  'soil',
  'pastInput',
  'purpose',
  'name',
  'goals',
  'sensitiveGroups',
  'choice',
] as const;

export type DraftField = (typeof DRAFT_FIELDS)[number];

export interface DraftChange {
  field: DraftField;
  action: 'SET' | 'DEFER' | 'DROP';
  said?: string;
  /** Already checked against the options on screen. */
  option?: { value: string; label: string };
  /** 1-based, as numbered by `draftItems`. */
  item?: number;
}

/** One thing the user will confirm: a watering, or a planting with its place. */
export interface DraftItem {
  drafts: CaptureDraftInput[];
  label: string;
}

const REFS = ['localRef', 'siteRef', 'unitRef'] as const;

/** The field asked for by each question; used to match options and re-ask. */
const FIELD_OF_SLOT: Record<string, DraftField> = {
  target: 'unit',
  eventType: 'activity',
  appliedAt: 'date',
  plannedStart: 'date',
  productionStart: 'date',
  dueDate: 'date',
  startDate: 'date',
  product: 'product',
  harvestQuantity: 'quantity',
  harvestQuality: 'quality',
  areaM2: 'area',
  productionScale: 'area',
  species: 'species',
  crops: 'species',
  outputType: 'outputType',
  location: 'location',
  householdLocation: 'location',
  soilType: 'soil',
  baselineInputNote: 'pastInput',
  purpose: 'purpose',
  farmName: 'name',
  displayName: 'name',
  goals: 'goals',
  sensitiveGroups: 'sensitiveGroups',
  siteChoice: 'choice',
  careTaskLink: 'choice',
  careTask: 'choice',
  template: 'choice',
};

export function fieldOfSlot(slot: string | undefined): DraftField | undefined {
  return slot === undefined ? undefined : FIELD_OF_SLOT[slot];
}

/** The question that asks for a field again, when one exists. */
export function slotOfField(field: DraftField): string | undefined {
  return Object.keys(FIELD_OF_SLOT).find(
    (slot) => FIELD_OF_SLOT[slot] === field,
  );
}

/** Groups the records of a draft into what the user calls "việc". */
export function draftItems(drafts: CaptureDraftInput[]): DraftItem[] {
  const groups: Array<{ refs: Set<string>; drafts: CaptureDraftInput[] }> = [];
  for (const draft of drafts) {
    const refs = REFS.map((key) => draft.payload[key]).filter(
      (ref): ref is string => typeof ref === 'string' && ref !== '',
    );
    const group = groups.find((item) => refs.some((ref) => item.refs.has(ref)));
    if (group) {
      group.drafts.push(draft);
      for (const ref of refs) group.refs.add(ref);
    } else {
      groups.push({ refs: new Set(refs), drafts: [draft] });
    }
  }
  return groups.map((group) => ({
    drafts: group.drafts,
    label: labelOf(group.drafts),
  }));
}

/** Names only: no amount, area or day may leave through a label. */
function labelOf(drafts: CaptureDraftInput[]): string {
  const main =
    drafts.find((draft) => draft.entityType === 'PRODUCTION_UNIT') ?? drafts[0];
  const { payload } = main ?? { payload: {} as Record<string, unknown> };
  const site = drafts.find((draft) => draft.entityType === 'SITE');
  const animal = payload.domain === 'LIVESTOCK' || payload.domain === 'AQUA';
  const parts = [
    actionOf(payload, main?.entityType, animal),
    payload.intent === 'reschedule_care_task' ? payload.title : undefined,
    payload.unitLabel ?? payload.speciesLabel,
    site?.payload.name,
  ];
  return parts
    .filter((part): part is string => typeof part === 'string' && part !== '')
    .join(' - ');
}

function actionOf(
  payload: Record<string, unknown>,
  entityType: string | undefined,
  animal: boolean,
): string {
  switch (payload.intent) {
    case 'create_crop_planting':
      return `${animal ? 'Nuôi' : 'Trồng'}${payload.planned === true ? ' dự kiến' : ''}`;
    case 'record_harvest':
      return 'Thu hoạch';
    case 'reschedule_care_task':
      return 'Dời lịch';
    case 'update_production_unit':
      return 'Sửa nơi trồng, nuôi';
    case 'request_care_plan':
      return 'Kế hoạch chăm sóc';
    case 'record_input_application':
      return payload.eventType === 'fertilizing'
        ? 'Bón phân'
        : payload.eventType === 'vaccination'
          ? 'Tiêm'
          : 'Phun thuốc';
    default: {
      if (entityType === 'FARM_PROFILE') return 'Hồ sơ vườn';
      if (entityType === 'HOUSEHOLD_PROFILE') return 'Hồ sơ hộ';
      const care = CARE_LABEL[String(payload.eventType)] ?? 'chăm sóc';
      return care.charAt(0).toUpperCase() + care.slice(1);
    }
  }
}
