import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import { HOUSEHOLD_PROFILE_Q_MAX } from '../../../shared/household-profile.js';
import { normalizeText } from '../../../shared/text/text.util.js';

export interface ExistingHouseholdProfile {
  displayName?: string | null;
  provinceCode?: string | null;
  communeCode?: string | null;
  goals?: readonly string[] | null;
  sensitiveGroups?: readonly string[] | null;
}

export type HouseholdProfileIntent =
  'onboarding_conversation' | 'update_household_profile';

const DEFER_PHRASE_PATTERN =
  /\b(de sau|de lai|nhac sau|luc khac|khong biet|chua biet|khong ro|chua ro)\b/;
const CANCEL_PATTERN =
  /^(?:huy|huy bo|huy phien|khong muon nua|dung lai)[.!?]*$/;

export function isDeferReplyText(text: string): boolean {
  const normalized = normalizeText(text)
    .replace(/[.!?,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized || CANCEL_PATTERN.test(normalized)) return false;
  if (DEFER_PHRASE_PATTERN.test(normalized)) return true;
  return /^(?:thoi|thoi nhe|thoi a|thoi vay)$/.test(normalized);
}

export function isCancelReplyText(text: string): boolean {
  return CANCEL_PATTERN.test(normalizeText(text));
}

export function householdIntentOf(
  drafts: CaptureDraftInput[],
): HouseholdProfileIntent | null {
  const draft = drafts.find((item) => item.entityType === 'HOUSEHOLD_PROFILE');
  const intent = draft?.payload.intent;
  return intent === 'onboarding_conversation' ||
    intent === 'update_household_profile'
    ? intent
    : null;
}

export function questionLimitForIntent(
  intent: HouseholdProfileIntent | null,
): number | null {
  return intent ? HOUSEHOLD_PROFILE_Q_MAX[intent] : null;
}

export function hasExistingLocation(
  existing: ExistingHouseholdProfile | undefined,
): boolean {
  return Boolean(
    existing?.provinceCode?.trim() && existing?.communeCode?.trim(),
  );
}

function normalizeComparable(field: string, value: unknown): unknown {
  if (field === 'displayName') {
    return typeof value === 'string' ? value.trim() : '';
  }
  if (field === 'provinceCode' || field === 'communeCode') {
    return typeof value === 'string' ? value.trim().toUpperCase() : '';
  }
  if (field === 'goals' || field === 'sensitiveGroups') {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.map((item) => String(item).trim().toLowerCase()))]
      .filter(Boolean)
      .sort();
  }
  return value;
}

export function existingHouseholdValue(
  field: string,
  existing: ExistingHouseholdProfile | undefined,
): unknown {
  if (!existing) return undefined;
  switch (field) {
    case 'displayName':
      return existing.displayName ?? '';
    case 'provinceCode':
      return existing.provinceCode ?? '';
    case 'communeCode':
      return existing.communeCode ?? '';
    case 'goals':
      return existing.goals ?? [];
    case 'sensitiveGroups':
      return existing.sensitiveGroups ?? [];
    default:
      return undefined;
  }
}

export function sameHouseholdValue(
  field: string,
  value: unknown,
  existing: ExistingHouseholdProfile | undefined,
): boolean {
  if (!existing) return false;
  return (
    JSON.stringify(normalizeComparable(field, value)) ===
    JSON.stringify(
      normalizeComparable(field, existingHouseholdValue(field, existing)),
    )
  );
}

export function householdDraftHasChange(
  draft: CaptureDraftInput,
  existing?: ExistingHouseholdProfile,
): boolean {
  const fields = [
    'displayName',
    'provinceCode',
    'communeCode',
    'goals',
    'sensitiveGroups',
  ];
  return fields.some(
    (field) =>
      Object.hasOwn(draft.payload, field) &&
      !sameHouseholdValue(field, draft.payload[field], existing),
  );
}

export function hasDeferredPath(
  draft: CaptureDraftInput,
  paths: readonly string[],
): boolean {
  return draft.fieldProvenance.some(
    (entry) =>
      paths.includes(entry.path) &&
      entry.source === 'user_skip' &&
      entry.status === 'deferred',
  );
}

export function hasDeferredSlot(
  drafts: CaptureDraftInput[],
  slot: string,
): boolean {
  const householdDraft = drafts.find(
    (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
  );
  const unitDraft = drafts.find(
    (draft) => draft.entityType === 'PRODUCTION_UNIT',
  );
  const siteDraft = drafts.find((draft) => draft.entityType === 'SITE');
  switch (slot) {
    case 'householdLocation':
      return Boolean(
        householdDraft &&
          (hasDeferredPath(householdDraft, ['householdLocation']) ||
            (hasDeferredPath(householdDraft, ['provinceCode']) &&
              hasDeferredPath(householdDraft, ['communeCode']))),
      );
    case 'species':
      return Boolean(
        unitDraft &&
          hasDeferredPath(unitDraft, ['species', 'speciesLabel', 'speciesId']),
      );
    case 'productionStart':
      return Boolean(
        unitDraft &&
          hasDeferredPath(unitDraft, ['productionStart', 'startDate']),
      );
    case 'productionScale':
      return Boolean(
        (siteDraft &&
          hasDeferredPath(siteDraft, ['productionScale', 'areaM2'])) ||
          (unitDraft &&
            hasDeferredPath(unitDraft, [
              'productionScale',
              'areaM2',
              'stockCount',
            ])),
      );
    default:
      return Boolean(householdDraft && hasDeferredPath(householdDraft, [slot]));
  }
}

function addDeferredEntry(
  draft: CaptureDraftInput,
  path: string,
  rawText: string,
): boolean {
  if (draft.payload[path] !== undefined) return false;
  const existing = draft.fieldProvenance.find((entry) => entry.path === path);
  if (
    existing &&
    existing.source === 'user_skip' &&
    existing.status === 'deferred'
  ) {
    return false;
  }
  if (existing) {
    existing.value = null;
    existing.source = 'user_skip';
    existing.status = 'deferred';
    existing.rawValue = rawText;
    delete existing.confidence;
    return true;
  }
  draft.fieldProvenance.push({
    path,
    value: null,
    source: 'user_skip',
    status: 'deferred',
    rawValue: rawText,
  });
  return true;
}

export function markSlotDeferred(
  drafts: CaptureDraftInput[],
  slot: string,
  rawText: string,
): boolean {
  const householdDraft = drafts.find(
    (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
  );
  const unitDraft = drafts.find(
    (draft) => draft.entityType === 'PRODUCTION_UNIT',
  );
  const siteDraft = drafts.find((draft) => draft.entityType === 'SITE');
  let changed = false;
  if (slot === 'householdLocation' || slot === 'location') {
    if (householdDraft) {
      const hasProvince =
        typeof householdDraft.payload.provinceCode === 'string' &&
        householdDraft.payload.provinceCode.trim().length > 0;
      const hasCommune =
        typeof householdDraft.payload.communeCode === 'string' &&
        householdDraft.payload.communeCode.trim().length > 0;
      if (!hasProvince) {
        changed =
          addDeferredEntry(householdDraft, 'provinceCode', rawText) || changed;
      }
      if (!hasCommune) {
        changed =
          addDeferredEntry(householdDraft, 'communeCode', rawText) || changed;
      }
      changed =
        addDeferredEntry(householdDraft, 'householdLocation', rawText) ||
        changed;
    }
    return changed;
  }
  if (slot === 'species') {
    if (unitDraft) {
      changed = addDeferredEntry(unitDraft, 'speciesLabel', rawText) || changed;
    }
    return changed;
  }
  if (slot === 'productionStart') {
    if (unitDraft) {
      changed = addDeferredEntry(unitDraft, 'startDate', rawText) || changed;
    }
    return changed;
  }
  if (slot === 'productionScale') {
    if (siteDraft) {
      changed = addDeferredEntry(siteDraft, 'areaM2', rawText) || changed;
    }
    if (unitDraft) {
      changed = addDeferredEntry(unitDraft, 'stockCount', rawText) || changed;
    }
    return changed;
  }
  if (householdDraft) {
    return addDeferredEntry(householdDraft, slot, rawText);
  }
  return false;
}

function unitMissingSpecies(unitDraft: CaptureDraftInput): boolean {
  const payload = unitDraft.payload;
  const hasLabel =
    typeof payload.speciesLabel === 'string' &&
    payload.speciesLabel.trim().length > 0;
  const hasId =
    typeof payload.speciesId === 'string' &&
    payload.speciesId.trim().length > 0;
  if (!hasLabel) return true;
  return payload.catalogStatus !== 'UNVERIFIED' && !hasId;
}

export function nextHouseholdQuestionSlot(
  drafts: CaptureDraftInput[],
  existing?: ExistingHouseholdProfile,
  includeOptional = true,
): string | null {
  const householdDraft = drafts.find(
    (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
  );
  if (!householdDraft) return null;
  const intent = householdIntentOf(drafts);
  if (!intent) return null;

  const hasProvince =
    typeof householdDraft.payload.provinceCode === 'string' &&
    householdDraft.payload.provinceCode.trim().length > 0;
  const hasCommune =
    typeof householdDraft.payload.communeCode === 'string' &&
    householdDraft.payload.communeCode.trim().length > 0;
  const locationMissing =
    intent === 'onboarding_conversation'
      ? hasProvince !== hasCommune ||
        (!hasProvince && !hasCommune && !hasExistingLocation(existing))
      : hasProvince !== hasCommune;

  if (locationMissing && !hasDeferredSlot(drafts, 'householdLocation')) {
    return 'householdLocation';
  }

  if (intent === 'update_household_profile') {
    const hasChange = householdDraftHasChange(householdDraft, existing);
    if (!hasChange && !hasDeferredSlot(drafts, 'householdProfileUpdate')) {
      return 'householdProfileUpdate';
    }
    return null;
  }

  const unitDrafts = drafts.filter(
    (draft) => draft.entityType === 'PRODUCTION_UNIT',
  );
  const speciesMissing = unitDrafts.some(unitMissingSpecies);
  if (speciesMissing && !hasDeferredSlot(drafts, 'species')) {
    return 'species';
  }
  const startMissing = unitDrafts.some((draft) => {
    const startDate = draft.payload.startDate;
    return typeof startDate !== 'string' || !startDate.trim();
  });
  if (startMissing && !hasDeferredSlot(drafts, 'productionStart')) {
    return 'productionStart';
  }

  // Optional recommended slot: ask scale only when the core onboarding slots
  // are already satisfied and the scale is still unknown.
  const hasUnitContent =
    unitDrafts.length > 0 &&
    !locationMissing &&
    !speciesMissing &&
    !startMissing;
  if (hasUnitContent) {
    const siteDraft = drafts.find((draft) => draft.entityType === 'SITE');
    const hasScale =
      (typeof siteDraft?.payload.areaM2 === 'number' &&
        siteDraft.payload.areaM2 > 0) ||
      unitDrafts.some(
        (draft) =>
          typeof draft.payload.stockCount === 'number' ||
          typeof draft.payload.areaM2 === 'number',
      );
    if (!hasScale && !hasDeferredSlot(drafts, 'productionScale')) {
      return 'productionScale';
    }
    if (includeOptional) {
      const hasDisplayName =
        typeof householdDraft.payload.displayName === 'string' &&
        householdDraft.payload.displayName.trim().length > 0;
      const hasGoals =
        Array.isArray(householdDraft.payload.goals) &&
        householdDraft.payload.goals.length > 0;
      const hasSensitiveGroups =
        Array.isArray(householdDraft.payload.sensitiveGroups) &&
        householdDraft.payload.sensitiveGroups.length > 0;
      for (const [slot, present] of [
        ['displayName', hasDisplayName],
        ['goals', hasGoals],
        ['sensitiveGroups', hasSensitiveGroups],
      ] as const) {
        if (!present && !hasDeferredSlot(drafts, slot)) return slot;
      }
    }
  }
  return null;
}

export function questionTurnMeta(
  extractedSlots: unknown,
): Record<string, unknown> {
  return typeof extractedSlots === 'object' &&
    extractedSlots !== null &&
    !Array.isArray(extractedSlots)
    ? (extractedSlots as Record<string, unknown>)
    : {};
}

export function askedSlotFromTurns(
  turns: Array<{ role: string; extractedSlots?: unknown }>,
): string | undefined {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (turn?.role !== 'ASSISTANT') continue;
    const meta = questionTurnMeta(turn.extractedSlots);
    if (typeof meta.slot === 'string' && meta.slot.trim()) {
      return meta.slot;
    }
    return undefined;
  }
  return undefined;
}

export function countQuestionTurns(
  turns: Array<{ role: string; extractedSlots?: unknown }>,
): number {
  return turns.filter((turn) => {
    if (turn.role !== 'ASSISTANT') return false;
    const meta = questionTurnMeta(turn.extractedSlots);
    return typeof meta.slot === 'string' && meta.slot.trim().length > 0;
  }).length;
}

export type HouseholdProfileFieldFocus =
  'displayName' | 'householdLocation' | 'goals' | 'sensitiveGroups';

/**
 * Resolve a `householdProfileUpdate` chip/choice to the concrete household
 * field the user wants to edit. Accepts machine values and Vietnamese labels
 * from both PWA chips and Assistant Center choices.
 */
export function resolveHouseholdProfileFieldSelection(
  value: unknown,
  label?: string,
  previousOptions: Array<{ value: string; label: string }> = [],
): HouseholdProfileFieldFocus | undefined {
  const resolved = resolveChipInput(value, label, previousOptions);
  const candidates = [resolved.value, resolved.label, value, label];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const raw = candidate.trim();
    if (!raw) continue;
    const stripped = stripOptionPrefix(raw);
    if (/^\d+$/.test(stripped)) continue;
    const key = normalizeText(stripped)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (!key) continue;
    if (
      [
        'displayname',
        'display name',
        'ho ten',
        'hoten',
        'ten hien thi',
        'ten',
        'name',
      ].includes(key)
    ) {
      return 'displayName';
    }
    if (
      [
        'householdlocation',
        'household location',
        'location',
        'noi o',
        'noi o hien tai',
        'dia ban',
        'dia ban ho',
        'provincecode',
        'communecode',
        'tinh thanh',
        'xa phuong',
      ].includes(key)
    ) {
      return 'householdLocation';
    }
    if (
      [
        'goals',
        'goal',
        'householdgoal',
        'householdgoals',
        'household goal',
        'household goals',
        'muc tieu',
        'muc tieu ho',
      ].includes(key)
    ) {
      return 'goals';
    }
    if (
      [
        'sensitivegroups',
        'sensitivegroup',
        'sensitive groups',
        'sensitive group',
        'householdsensitivegroup',
        'householdsensitivegroups',
        'nhom can chu y',
        'nhom can luu y',
      ].includes(key)
    ) {
      return 'sensitiveGroups';
    }
  }
  return undefined;
}

export function stripOptionPrefix(value: string): string {
  let normalized = value.trim();
  if (/^option:/i.test(normalized)) {
    normalized = normalized.slice('option:'.length).trim();
  }
  return normalized;
}

export function resolveChipInput(
  value: unknown,
  label: string | undefined,
  previousOptions: Array<{ value: string; label: string }>,
): { slot?: string; value: unknown; label?: string } {
  if (typeof value !== 'string') {
    return { value, label };
  }
  const raw = stripOptionPrefix(value);
  if (/^\d+$/.test(raw)) {
    const option = previousOptions[Number(raw)];
    if (option) {
      return { value: option.value, label: option.label };
    }
  }
  const optionMatch = previousOptions.find(
    (option) => option.value === raw || option.label === raw,
  );
  if (optionMatch) {
    return { value: optionMatch.value, label: optionMatch.label };
  }
  const prefix = /^([a-zA-Z][a-zA-Z0-9_]*):(.*)$/.exec(raw);
  if (prefix?.[1] && prefix[2] !== undefined) {
    return { slot: prefix[1], value: prefix[2].trim(), label };
  }
  return { value: raw, label };
}
