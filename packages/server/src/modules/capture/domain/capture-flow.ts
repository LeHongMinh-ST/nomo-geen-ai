import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import {
  assertValidDrafts,
  assertValidHouseholdLocations,
  computeMissingRequired,
  recomputeMissingRequired,
} from './draft-validator.js';
import {
  askedSlotFromTurns,
  countQuestionTurns,
  type ExistingHouseholdProfile,
  type HouseholdProfileFieldFocus,
  type HouseholdProfileIntent,
  hasDeferredSlot,
  householdIntentOf,
  isCancelReplyText,
  isDeferReplyText,
  isInfoRefusalText,
  markSlotDeferred,
  nextHouseholdQuestionSlot,
  questionLimitForIntent,
  resolveHouseholdProfileFieldSelection,
} from './household-planner.js';

export interface HouseholdDraftSummary {
  askedSlot?: string;
  questionTurns: number;
  missing: string[];
  intent: HouseholdProfileIntent | null;
  questionLimit: number | null;
  nextSlot: string | null;
  deferredSlots: string[];
}

export interface HouseholdReplyOutcome {
  kind: 'NONE' | 'CANCEL' | 'DEFER' | 'SELECT_FIELD';
  changed: boolean;
  selectedField?: HouseholdProfileFieldFocus;
}

/** Recompute draft obligations and return the remaining missing slots. */
export function refreshMissingRequired(
  drafts: CaptureDraftInput[],
  existingHousehold?: ExistingHouseholdProfile,
): string[] {
  recomputeMissingRequired(drafts, existingHousehold);
  return computeMissingRequired(drafts);
}

/** Validate draft payloads and optionally check household location pairs. */
export async function validateCaptureDrafts(
  drafts: CaptureDraftInput[],
  options: {
    draftValidation?: {
      allowMissingRequired?: boolean;
      existingHousehold?: ExistingHouseholdProfile;
    };
    locationPairExists?: (
      provinceCode: string,
      communeCode: string,
    ) => Promise<boolean>;
  } = {},
): Promise<void> {
  if (options.draftValidation) {
    assertValidDrafts(drafts, options.draftValidation);
  }
  if (options.locationPairExists) {
    await assertValidHouseholdLocations(drafts, options.locationPairExists);
  }
}

/** Summarize the household-profile question state for a capture turn. */
export function summarizeHouseholdDrafts(input: {
  drafts: CaptureDraftInput[];
  turns?: Array<{ role: string; extractedSlots?: unknown }>;
  existingHousehold?: ExistingHouseholdProfile;
  includeOptional?: boolean;
}): HouseholdDraftSummary {
  const missing = computeMissingRequired(input.drafts);
  const intent = householdIntentOf(input.drafts);
  const askedSlot = input.turns ? askedSlotFromTurns(input.turns) : undefined;
  const questionTurns = input.turns ? countQuestionTurns(input.turns) : 0;
  const nextSlot = intent
    ? nextHouseholdQuestionSlot(
        input.drafts,
        input.existingHousehold,
        input.includeOptional ?? true,
      )
    : null;
  return {
    ...(askedSlot ? { askedSlot } : {}),
    questionTurns,
    missing,
    intent,
    questionLimit: questionLimitForIntent(intent),
    nextSlot,
    deferredSlots: missing.filter((slot) =>
      hasDeferredSlot(input.drafts, slot),
    ),
  };
}

/**
 * Interpret household-profile cancel/defer replies, defer chips, or a field
 * selection choice. Mutates drafts only when deferring a slot.
 */
export function interpretHouseholdReply(input: {
  text?: string;
  defer?: boolean;
  classifyOnly?: boolean;
  drafts?: CaptureDraftInput[];
  existingHousehold?: ExistingHouseholdProfile;
  askedSlot?: string;
  previousOptions?: Array<{ value: string; label: string }>;
  expectingUpdateField?: boolean;
  choice?: { value: unknown; label?: string; slot?: string };
}): HouseholdReplyOutcome {
  const text = input.text ?? '';
  if (input.classifyOnly || (!input.drafts && !input.choice && !input.defer)) {
    if (isDeferReplyText(text) || isInfoRefusalText(text)) {
      return { kind: 'DEFER', changed: false };
    }
    if (isCancelReplyText(text)) return { kind: 'CANCEL', changed: false };
    return { kind: 'NONE', changed: false };
  }
  if (input.defer) {
    if (!input.drafts) return { kind: 'DEFER', changed: false };
    const missing = computeMissingRequired(input.drafts);
    const target = input.askedSlot ?? missing[0];
    if (!target) return { kind: 'DEFER', changed: false };
    const changed = markSlotDeferred(input.drafts, target, text);
    if (changed) refreshMissingRequired(input.drafts, input.existingHousehold);
    return { kind: 'DEFER', changed };
  }
  if (input.choice) {
    if (!input.expectingUpdateField) return { kind: 'NONE', changed: false };
    const selectedField = resolveHouseholdProfileFieldSelection(
      input.choice.value,
      input.choice.label,
      input.previousOptions,
    );
    return selectedField
      ? { kind: 'SELECT_FIELD', selectedField, changed: false }
      : { kind: 'NONE', changed: false };
  }
  const drafts = input.drafts ?? [];
  if (drafts.length > 0) {
    if (isCancelReplyText(text)) return { kind: 'CANCEL', changed: false };
    if (isDeferReplyText(text) || isInfoRefusalText(text)) {
      const missing = computeMissingRequired(drafts);
      const target =
        input.askedSlot ??
        missing[0] ??
        nextHouseholdQuestionSlot(drafts, input.existingHousehold) ??
        undefined;
      if (target) {
        recomputeMissingRequired(drafts, input.existingHousehold);
        const changed = markSlotDeferred(drafts, target, text);
        if (changed) {
          refreshMissingRequired(drafts, input.existingHousehold);
        }
        return { kind: 'DEFER', changed };
      }
    }
  }
  if (input.expectingUpdateField) {
    const selectedField = resolveHouseholdProfileFieldSelection(
      text,
      undefined,
      input.previousOptions,
    );
    if (selectedField) {
      return { kind: 'SELECT_FIELD', selectedField, changed: false };
    }
  }
  return { kind: 'NONE', changed: false };
}
