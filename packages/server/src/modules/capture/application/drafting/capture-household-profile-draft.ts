import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import { extractHouseholdSlots } from '../../../../shared/text/slot-extraction.js';
import { normalizeHouseholdProfilePatch } from '../../../access-household/domain/household.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import {
  type ExistingHouseholdProfile,
  sameHouseholdValue,
} from '../../domain/household-planner.js';
import type { BuildContext } from './capture-build-context.js';
import { slotEvidence } from './capture-draft-pure.js';
import {
  canonicalGoalValues,
  canonicalSensitiveGroupValues,
} from './capture-support.js';

interface HouseholdProfileDraftDeps {
  loadExistingHousehold(householdId: string): Promise<ExistingHouseholdProfile>;
  resolveLocationFromText(
    text: string,
  ): Promise<{ provinceCode: string; communeCode: string } | null>;
  buildDrafts(ctx: BuildContext): Promise<CaptureDraftInput[]>;
}

/** Builds household profile drafts, including planting when onboarding names a crop. */
export async function buildHouseholdProfileDrafts(
  ctx: BuildContext,
  deps: HouseholdProfileDraftDeps,
): Promise<CaptureDraftInput[]> {
  const slots = ctx.item.slots ?? {};
  const parsed = extractHouseholdSlots(ctx.text).slots;
  const existing =
    ctx.existingHousehold ??
    (await deps.loadExistingHousehold(ctx.householdId));
  const isUpdate = ctx.intent === 'update_household_profile';
  const payload: Record<string, unknown> = {
    intent: ctx.intent,
    rawText: ctx.text,
  };
  const provenance: FieldProvenance[] = [];
  const addField = (
    path: string,
    value: unknown,
    source: FieldProvenance['source'] = ctx.source,
    status: FieldProvenance['status'] = 'auto',
    evidencePath = path,
    rawFallback: unknown = ctx.text,
    confidenceFallback = ctx.confidence,
  ) => {
    const evidence = slotEvidence(ctx.item, evidencePath);
    payload[path] = value;
    provenance.push({
      path,
      value,
      source,
      status,
      confidence: evidence.confidence ?? confidenceFallback,
      rawValue: evidence.rawValue ?? rawFallback,
    });
  };
  const shouldSkipUnchanged = (path: string, value: unknown) =>
    isUpdate && sameHouseholdValue(path, value, existing);

  const displayName =
    typeof slots.displayName === 'string' && slots.displayName.trim()
      ? slots.displayName.trim()
      : typeof parsed.displayName === 'string'
        ? parsed.displayName
        : undefined;
  if (displayName && !shouldSkipUnchanged('displayName', displayName)) {
    addField('displayName', displayName);
  }

  const goalsRaw = Array.isArray(slots.goals)
    ? slots.goals
    : Array.isArray(parsed.goals)
      ? parsed.goals
      : undefined;
  if (goalsRaw) {
    const goals =
      normalizeHouseholdProfilePatch({
        goals: canonicalGoalValues(goalsRaw),
      }).goals ?? [];
    if (goals.length > 0 && !shouldSkipUnchanged('goals', goals)) {
      addField('goals', goals);
    }
  }
  const groupsRaw = Array.isArray(slots.sensitiveGroups)
    ? slots.sensitiveGroups
    : Array.isArray(parsed.sensitiveGroups)
      ? parsed.sensitiveGroups
      : undefined;
  if (groupsRaw) {
    const groups =
      normalizeHouseholdProfilePatch({
        sensitiveGroups: canonicalSensitiveGroupValues(groupsRaw),
      }).sensitiveGroups ?? [];
    if (groups.length > 0 && !shouldSkipUnchanged('sensitiveGroups', groups)) {
      addField('sensitiveGroups', groups);
    }
  }

  let locationPair: { provinceCode: string; communeCode: string } | null = null;
  const slotProvince =
    typeof slots.provinceCode === 'string' ? slots.provinceCode.trim() : '';
  const slotCommune =
    typeof slots.communeCode === 'string' ? slots.communeCode.trim() : '';
  if (slotProvince && slotCommune) {
    locationPair = {
      provinceCode: slotProvince.toUpperCase(),
      communeCode: slotCommune.toUpperCase(),
    };
  } else {
    const resolved = await deps.resolveLocationFromText(ctx.text);
    if (resolved) locationPair = resolved;
  }
  if (locationPair) {
    const unchangedLocation =
      isUpdate &&
      sameHouseholdValue('provinceCode', locationPair.provinceCode, existing) &&
      sameHouseholdValue('communeCode', locationPair.communeCode, existing);
    if (!unchangedLocation) {
      addField(
        'provinceCode',
        locationPair.provinceCode,
        ctx.source,
        'auto',
        'provinceText',
      );
      addField(
        'communeCode',
        locationPair.communeCode,
        ctx.source,
        'auto',
        'communeText',
      );
    }
  } else if (
    ctx.intent === 'onboarding_conversation' &&
    typeof existing.provinceCode === 'string' &&
    existing.provinceCode.trim() &&
    typeof existing.communeCode === 'string' &&
    existing.communeCode.trim()
  ) {
    addField(
      'provinceCode',
      existing.provinceCode.trim().toUpperCase(),
      'context',
      'confirmed',
      'provinceCode',
      existing.provinceCode,
      1,
    );
    addField(
      'communeCode',
      existing.communeCode.trim().toUpperCase(),
      'context',
      'confirmed',
      'communeCode',
      existing.communeCode,
      1,
    );
  }

  if (ctx.intent === 'onboarding_conversation') {
    // Merge known profile fields into the onboarding snapshot so they are
    // visible on the confirmation card and never re-asked.
    if (
      !Object.hasOwn(payload, 'displayName') &&
      typeof existing.displayName === 'string' &&
      existing.displayName.trim()
    ) {
      addField(
        'displayName',
        existing.displayName.trim(),
        'context',
        'confirmed',
        'displayName',
        existing.displayName,
        1,
      );
    }
    if (
      !Object.hasOwn(payload, 'goals') &&
      Array.isArray(existing.goals) &&
      existing.goals.length > 0
    ) {
      addField(
        'goals',
        [...existing.goals],
        'context',
        'confirmed',
        'goals',
        existing.goals.join(', '),
        1,
      );
    }
    if (
      !Object.hasOwn(payload, 'sensitiveGroups') &&
      Array.isArray(existing.sensitiveGroups) &&
      existing.sensitiveGroups.length > 0
    ) {
      addField(
        'sensitiveGroups',
        [...existing.sensitiveGroups],
        'context',
        'confirmed',
        'sensitiveGroups',
        existing.sensitiveGroups.join(', '),
        1,
      );
    }
  }

  const draft: CaptureDraftInput = {
    operation: 'UPDATE',
    entityType: 'HOUSEHOLD_PROFILE',
    targetId: ctx.householdId,
    payload,
    fieldProvenance: provenance,
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
  const drafts: CaptureDraftInput[] = [draft];
  if (ctx.intent === 'onboarding_conversation') {
    const unitSlots = [
      'speciesLabel',
      'speciesId',
      'areaM2',
      'stockCount',
      'headCount',
      'siteType',
      'startDate',
      'domain',
      'ageDays',
      'ageMonths',
    ] as const;
    const explicitUnitContent = unitSlots
      .filter((key) => key !== 'domain')
      .some((key) => slots[key] !== undefined);
    const hasUnitContent =
      explicitUnitContent ||
      (slots.domain !== undefined && ctx.units.length === 0);
    const shouldBuildUnit =
      hasUnitContent ||
      Boolean(ctx.sessionContext.unitId) ||
      Boolean(ctx.sessionContext.siteId) ||
      ctx.units.length === 0;
    if (shouldBuildUnit) {
      const plantingCtx: BuildContext = {
        ...ctx,
        intent: 'create_crop_planting',
        item: { ...ctx.item, intent: 'create_crop_planting' },
        existingHousehold: existing,
      };
      const planting = await deps.buildDrafts(plantingCtx);
      drafts.push(...planting);
    }
  }
  refreshMissingRequired(drafts, existing);
  return drafts;
}
