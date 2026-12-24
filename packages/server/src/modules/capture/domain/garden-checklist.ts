import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';

export type GardenField =
  | 'areaM2'
  | 'crops'
  | 'location'
  | 'purpose'
  | 'soilType'
  | 'baselineInputNote'
  | 'plannedStart';

export type GardenFieldState = 'COMPLETED' | 'MISSING' | 'DEFERRED';

export interface GardenChecklistItem {
  field: GardenField;
  label: string;
  state: GardenFieldState;
  required: boolean;
}

const LABELS: Record<GardenField, string> = {
  location: 'Vị trí',
  plannedStart: 'Ngày dự kiến trồng',
  areaM2: 'Diện tích',
  crops: 'Cây trồng',
  soilType: 'Đất hiện tại',
  baselineInputNote: 'Phân hoặc thuốc đã dùng',
  purpose: 'Mục đích',
};

const ORDER: GardenField[] = [
  'location',
  'plannedStart',
  'areaM2',
  'crops',
  'soilType',
  'baselineInputNote',
  'purpose',
];

export const RECOMMENDED_GARDEN_FIELDS: readonly GardenField[] = [
  'areaM2',
  'crops',
  'soilType',
  'baselineInputNote',
  'purpose',
];

function nonEmpty(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function deferred(
  draft: CaptureDraftInput | undefined,
  paths: readonly string[],
): boolean {
  if (!draft) return false;
  return draft.fieldProvenance.some(
    (entry) =>
      paths.includes(entry.path) &&
      entry.source === 'user_skip' &&
      entry.status === 'deferred',
  );
}

function plannedStartDeferred(drafts: CaptureDraftInput[]): boolean {
  return drafts.some(
    (draft) =>
      deferred(draft, ['plannedStart', 'expectedStartAt', 'startDate']) ||
      draft.warnings.some((warning) =>
        warning.startsWith('Chưa rõ ngày trồng'),
      ),
  );
}

/**
 * Derives the seven garden-profile items from the open drafts, without
 * persisting anything. Returns null for sessions that are not declaring a
 * garden (for example a single-area edit on an existing farm). The answers live
 * in the garden draft, so without one there is nothing to ask: a planned bed
 * alone must not be asked for the size of the whole garden.
 */
export function gardenChecklist(
  drafts: CaptureDraftInput[],
  existingFarm?: Record<string, unknown>,
): GardenChecklistItem[] | null {
  const farmDraft = drafts.find((draft) => draft.entityType === 'FARM_PROFILE');
  const plannedCrops = drafts.some((draft) => {
    if (
      draft.entityType !== 'PRODUCTION_UNIT' ||
      draft.payload.planned !== true
    ) {
      return false;
    }
    const domain = String(draft.payload.domain ?? 'CROP').toUpperCase();
    return domain !== 'LIVESTOCK' && domain !== 'AQUA';
  });
  if (!farmDraft) return null;
  const declaresFarm =
    farmDraft.operation === 'CREATE' &&
    farmDraft.payload.intent === 'declare_farm_profile';
  if (!declaresFarm && !plannedCrops) return null;

  const units = drafts.filter(
    (draft) =>
      draft.entityType === 'PRODUCTION_UNIT' &&
      nonEmpty(draft.payload.speciesLabel),
  );
  const existingCrops = Array.isArray(existingFarm?.crops)
    ? (existingFarm.crops as unknown[]).filter((item) => nonEmpty(item))
    : [];
  const farmHas = (field: string): boolean => {
    const value = farmDraft.payload[field];
    if (nonEmpty(value)) return true;
    const saved = existingFarm?.[field];
    return nonEmpty(saved);
  };
  const hasLocation =
    (nonEmpty(farmDraft.payload.provinceCode) &&
      nonEmpty(farmDraft.payload.communeCode)) ||
    (nonEmpty(existingFarm?.provinceCode) &&
      nonEmpty(existingFarm?.communeCode));

  const stateOf = (
    field: GardenField,
    complete: boolean,
    paths: readonly string[] = [field],
  ): GardenFieldState => {
    if (field === 'plannedStart' && plannedStartDeferred(drafts)) {
      return 'DEFERRED';
    }
    if (complete) return 'COMPLETED';
    if (
      deferred(farmDraft, paths) ||
      drafts.some((draft) => deferred(draft, paths))
    ) {
      return 'DEFERRED';
    }
    return 'MISSING';
  };

  const plannedRequired =
    plannedCrops ||
    farmDraft.missingRequired?.includes('plannedStart') === true;
  const plannedComplete =
    farmHas('expectedStartAt') ||
    units.some((draft) => nonEmpty(draft.payload.startDate)) ||
    drafts.some(
      (draft) =>
        draft.payload.planned === true && nonEmpty(draft.payload.startDate),
    );

  const states: Record<GardenField, GardenFieldState> = {
    location: stateOf('location', hasLocation, [
      'location',
      'provinceCode',
      'communeCode',
    ]),
    plannedStart: stateOf('plannedStart', plannedComplete, [
      'plannedStart',
      'expectedStartAt',
      'startDate',
    ]),
    areaM2: stateOf('areaM2', farmHas('areaM2')),
    crops: stateOf('crops', units.length > 0 || existingCrops.length > 0, [
      'species',
      'speciesLabel',
      'speciesId',
    ]),
    purpose: stateOf('purpose', farmHas('purpose')),
    soilType: stateOf('soilType', farmHas('soilType') || farmHas('soilNotes'), [
      'soilType',
      'soilNotes',
    ]),
    baselineInputNote: stateOf(
      'baselineInputNote',
      farmHas('baselineInputNote'),
    ),
  };

  return ORDER.map((field) => ({
    field,
    label: LABELS[field],
    state: states[field],
    required:
      field === 'location' || (field === 'plannedStart' && plannedRequired),
  }));
}

/** The next item to ask about, in the documented order. */
export function nextGardenField(
  items: GardenChecklistItem[],
): GardenField | null {
  for (const field of ORDER) {
    const item = items.find((entry) => entry.field === field);
    if (item?.state !== 'MISSING') continue;
    // Planned start is only asked when there are planned crops (required).
    if (field === 'plannedStart' && !item.required) continue;
    return field;
  }
  return null;
}
