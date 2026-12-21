import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import {
  askedSlotFromTurns,
  countQuestionTurns,
  hasDeferredSlot,
  markSlotDeferred,
  nextHouseholdQuestionSlot,
} from '../household-planner.js';

function draft(
  entityType: CaptureDraftInput['entityType'],
  payload: Record<string, unknown>,
): CaptureDraftInput {
  return {
    operation: entityType === 'HOUSEHOLD_PROFILE' ? 'UPDATE' : 'CREATE',
    entityType,
    payload,
    fieldProvenance: [],
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
}

describe('household slot planner', () => {
  it('asks location before species when both are missing, then species, then recommended scale', () => {
    const drafts = [
      draft('HOUSEHOLD_PROFILE', { intent: 'onboarding_conversation' }),
      draft('PRODUCTION_UNIT', {
        intent: 'create_crop_planting',
        domain: 'CROP',
        startDate: '2026-12-21',
      }),
    ];
    expect(nextHouseholdQuestionSlot(drafts)).toBe('householdLocation');
    expect(
      nextHouseholdQuestionSlot(drafts, {
        provinceCode: '01',
        communeCode: '00004',
        goals: [],
        sensitiveGroups: [],
      }),
    ).toBe('species');

    const withSpecies = structuredClone(drafts);
    const unit = withSpecies.find(
      (item) => item.entityType === 'PRODUCTION_UNIT',
    );
    if (!unit) throw new Error('missing unit draft');
    unit.payload.speciesLabel = 'Cải ngọt';
    unit.payload.speciesId = 'CROP_CABBAGE_SWEET';
    expect(
      nextHouseholdQuestionSlot(withSpecies, {
        provinceCode: '01',
        communeCode: '00004',
        goals: [],
        sensitiveGroups: [],
      }),
    ).toBe('productionScale');
  });

  it('skips deferred slots and never re-asks update fields already known', () => {
    const drafts = [
      draft('HOUSEHOLD_PROFILE', { intent: 'onboarding_conversation' }),
      draft('PRODUCTION_UNIT', {
        intent: 'create_crop_planting',
        domain: 'CROP',
        startDate: '2026-12-21',
      }),
    ];
    const existing = {
      provinceCode: '01',
      communeCode: '00004',
      goals: ['market_sale'],
      sensitiveGroups: ['children'],
    };
    expect(markSlotDeferred(drafts, 'species', 'Để sau')).toBe(true);
    expect(hasDeferredSlot(drafts, 'species')).toBe(true);
    expect(nextHouseholdQuestionSlot(drafts, existing)).toBeNull();
    expect(markSlotDeferred(drafts, 'species', 'Để sau')).toBe(false);

    const update = [
      draft('HOUSEHOLD_PROFILE', { intent: 'update_household_profile' }),
    ];
    expect(nextHouseholdQuestionSlot(update, existing)).toBe(
      'householdProfileUpdate',
    );
    markSlotDeferred(update, 'householdProfileUpdate', 'Để sau');
    expect(nextHouseholdQuestionSlot(update, existing)).toBeNull();
  });

  it('counts only question turns carrying a slot and reads the asked slot', () => {
    const turns = [
      { role: 'USER', extractedSlots: null },
      { role: 'ASSISTANT', extractedSlots: { options: [], slot: 'species' } },
      { role: 'USER', extractedSlots: { slot: 'species', value: 'x' } },
      { role: 'ASSISTANT', extractedSlots: { options: [] } },
    ];
    expect(countQuestionTurns(turns)).toBe(1);
    expect(
      askedSlotFromTurns([
        { role: 'ASSISTANT', extractedSlots: { options: [], slot: 'species' } },
        { role: 'USER', extractedSlots: null },
      ]),
    ).toBe('species');
    expect(
      askedSlotFromTurns([{ role: 'ASSISTANT', extractedSlots: {} }]),
    ).toBeUndefined();
  });
});
