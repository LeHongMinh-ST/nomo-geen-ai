import { describe, expect, it } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { interpretHouseholdReply } from '../capture-flow.js';
import {
  askedSlotFromTurns,
  countQuestionTurns,
  hasDeferredSlot,
  isInfoRefusalText,
  isSoftDeferReplyText,
  markSlotDeferred,
  nextHouseholdQuestionSlot,
  resolveHouseholdProfileFieldSelection,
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
  it('nhận diện từ chối cung cấp thông tin và hoãn mục đang hỏi', () => {
    const text = 'tôi không thích cung cấp thông tin.';
    expect(isInfoRefusalText(text)).toBe(true);
    expect(isSoftDeferReplyText(text)).toBe(true);
    expect(isInfoRefusalText('tôi muốn cung cấp thông tin')).toBe(false);

    const farm = draft('FARM_PROFILE', {
      intent: 'declare_farm_profile',
    });
    expect(
      interpretHouseholdReply({ text, drafts: [farm], askedSlot: 'location' }),
    ).toMatchObject({ kind: 'DEFER', changed: true });
    expect(
      farm.fieldProvenance.find((entry) => entry.path === 'location'),
    ).toMatchObject({ source: 'user_skip', status: 'deferred' });
  });

  it('maps chip values and labels to the pending update field', () => {
    expect(resolveHouseholdProfileFieldSelection('displayName', 'Họ tên')).toBe(
      'displayName',
    );
    expect(resolveHouseholdProfileFieldSelection('location', 'Nơi ở')).toBe(
      'householdLocation',
    );
    expect(resolveHouseholdProfileFieldSelection('goals', 'Mục tiêu')).toBe(
      'goals',
    );
    expect(
      resolveHouseholdProfileFieldSelection(
        'sensitiveGroups',
        'Nhóm cần chú ý',
      ),
    ).toBe('sensitiveGroups');
    expect(
      resolveHouseholdProfileFieldSelection('option:1', 'Họ tên', [
        { value: 'goals', label: 'Mục tiêu' },
        { value: 'displayName', label: 'Họ tên' },
      ]),
    ).toBe('displayName');
    expect(
      resolveHouseholdProfileFieldSelection('market_sale', 'Bán ra thị trường'),
    ).toBeUndefined();
  });

  it('asks optional slots after scale only when enabled and marks partial location deferred', () => {
    const drafts = [
      draft('HOUSEHOLD_PROFILE', {
        intent: 'onboarding_conversation',
        displayName: 'Hộ A',
      }),
      draft('SITE', { intent: 'create_crop_planting', areaM2: 20 }),
      draft('PRODUCTION_UNIT', {
        intent: 'create_crop_planting',
        speciesLabel: 'Cải ngọt',
        speciesId: 'CROP_CABBAGE_SWEET',
        startDate: '2026-12-21',
      }),
    ];
    const existing = {
      provinceCode: '01',
      communeCode: '00004',
      displayName: 'Hộ A',
      goals: [],
      sensitiveGroups: [],
    };
    expect(nextHouseholdQuestionSlot(drafts, existing, false)).toBeNull();
    expect(nextHouseholdQuestionSlot(drafts, existing)).toBe('goals');
    markSlotDeferred(drafts, 'goals', 'Để sau');
    expect(nextHouseholdQuestionSlot(drafts, existing)).toBe('sensitiveGroups');

    const partial = [
      draft('HOUSEHOLD_PROFILE', {
        intent: 'update_household_profile',
        provinceCode: '01',
      }),
    ];
    expect(markSlotDeferred(partial, 'householdLocation', 'Để sau')).toBe(true);
    expect(hasDeferredSlot(partial, 'householdLocation')).toBe(true);
    const locationDeferred = partial[0]?.fieldProvenance.find(
      (entry) => entry.path === 'householdLocation',
    );
    expect(locationDeferred).toMatchObject({
      source: 'user_skip',
      status: 'deferred',
    });
    expect(
      partial[0]?.fieldProvenance.find((entry) => entry.path === 'communeCode'),
    ).toMatchObject({ source: 'user_skip', status: 'deferred' });
  });
});
