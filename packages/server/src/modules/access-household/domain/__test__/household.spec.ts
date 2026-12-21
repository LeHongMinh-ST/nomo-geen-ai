import { describe, expect, it } from 'vitest';
import {
  normalizeHouseholdProfilePatch,
  normalizeHouseholdSafetyProfile,
  validateLocation,
} from '../household.js';

describe('household profile domain validation', () => {
  it('normalizes displayName and keeps the 1-160 character rule', () => {
    expect(
      normalizeHouseholdProfilePatch({ displayName: '  Nguyễn Thị Lan  ' }),
    ).toEqual({ displayName: 'Nguyễn Thị Lan' });
    expect(() =>
      normalizeHouseholdProfilePatch({ displayName: '   ' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_DISPLAY_NAME' }));
    expect(() =>
      normalizeHouseholdProfilePatch({ displayName: 'x'.repeat(161) }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_DISPLAY_NAME' }));
  });

  it('normalizes province/commune codes and rejects incomplete or malformed locations', () => {
    expect(validateLocation(' 01 ', ' 00004 ')).toEqual({
      provinceCode: '01',
      communeCode: '00004',
    });
    expect(
      normalizeHouseholdProfilePatch({
        provinceCode: '79',
        communeCode: '26743',
      }),
    ).toEqual({ provinceCode: '79', communeCode: '26743' });
    expect(() =>
      normalizeHouseholdProfilePatch({ provinceCode: '01' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_LOCATION' }));
    expect(() =>
      normalizeHouseholdProfilePatch({
        provinceCode: '01',
        communeCode: 'x',
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_LOCATION' }));
    expect(() =>
      normalizeHouseholdProfilePatch({
        provinceCode: '01',
        communeCode: '00004',
        districtCode: '01001',
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_HOUSEHOLD_PROFILE_FIELD' }),
    );
    expect(() => normalizeHouseholdProfilePatch({})).toThrowError(
      expect.objectContaining({ code: 'HOUSEHOLD_PROFILE_EMPTY' }),
    );
  });

  it('normalizes canonical goal and sensitive-group lists and rejects unknown values', () => {
    expect(
      normalizeHouseholdProfilePatch({
        goals: [' MARKET_SALE ', 'family_food', 'market_sale'],
        sensitiveGroups: ['Children', 'pregnant', 'children'],
      }),
    ).toEqual({
      goals: ['market_sale', 'family_food'],
      sensitiveGroups: ['children', 'pregnant'],
    });
    expect(() =>
      normalizeHouseholdProfilePatch({ goals: ['organic'] }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_HOUSEHOLD_GOAL' }));
    expect(() =>
      normalizeHouseholdProfilePatch({ goals: 'market_sale' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_HOUSEHOLD_GOAL' }));
    expect(() => normalizeHouseholdProfilePatch({ goals: [42] })).toThrowError(
      expect.objectContaining({ code: 'INVALID_HOUSEHOLD_GOAL' }),
    );
    expect(() =>
      normalizeHouseholdProfilePatch({ sensitiveGroups: ['diabetes'] }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_SENSITIVE_GROUP' }),
    );
  });

  it('validates legacy safety-profile groups and syncs sensitiveGroups', () => {
    expect(
      normalizeHouseholdSafetyProfile({
        groups: ['Children', 'children'],
        note: 'legacy',
      }),
    ).toEqual({
      safetyProfile: { groups: ['children'], note: 'legacy' },
      sensitiveGroups: ['children'],
    });
    expect(
      normalizeHouseholdSafetyProfile({ note: 'keep groups column unchanged' }),
    ).toEqual({
      safetyProfile: { note: 'keep groups column unchanged' },
    });
    expect(normalizeHouseholdSafetyProfile(null)).toEqual({
      safetyProfile: null,
      sensitiveGroups: [],
    });
    expect(() =>
      normalizeHouseholdSafetyProfile({ groups: ['diabetes'] }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_SENSITIVE_GROUP' }),
    );
  });
});
