import { describe, expect, it } from 'vitest';
import {
  HOUSEHOLD_GOAL_CODES,
  HOUSEHOLD_GOAL_LABELS,
  HOUSEHOLD_GOAL_OPTIONS,
  HOUSEHOLD_GOALS,
  HOUSEHOLD_PROFILE_MAX_GOALS,
  HOUSEHOLD_PROFILE_Q_MAX,
  HOUSEHOLD_PROFILE_SLOTS,
  householdGoalLabel,
  isHouseholdGoal,
  isSensitiveGroup,
  parseHouseholdGoalList,
  parseSensitiveGroupList,
  resolveHouseholdGoalInput,
  resolveSensitiveGroupInput,
  SENSITIVE_GROUP_CODES,
  SENSITIVE_GROUP_LABELS,
  SENSITIVE_GROUP_OPTIONS,
  SENSITIVE_GROUPS,
  sensitiveGroupLabel,
} from '../household-profile.js';

describe('HOUSEHOLD_PROFILE shared contract', () => {
  it('defines canonical codes, labels and options in one place', () => {
    expect(HOUSEHOLD_GOALS).toEqual([
      HOUSEHOLD_GOAL_CODES.familyFood,
      HOUSEHOLD_GOAL_CODES.marketSale,
      HOUSEHOLD_GOAL_CODES.safeProduce,
      HOUSEHOLD_GOAL_CODES.costSaving,
    ]);
    expect(SENSITIVE_GROUPS).toEqual([
      SENSITIVE_GROUP_CODES.children,
      SENSITIVE_GROUP_CODES.elderly,
      SENSITIVE_GROUP_CODES.pregnant,
    ]);
    expect(HOUSEHOLD_PROFILE_MAX_GOALS).toBe(4);
    expect(HOUSEHOLD_GOAL_OPTIONS.map((option) => option.value)).toEqual(
      HOUSEHOLD_GOALS,
    );
    expect(SENSITIVE_GROUP_OPTIONS.map((option) => option.value)).toEqual(
      SENSITIVE_GROUPS,
    );
    for (const code of HOUSEHOLD_GOALS) {
      expect(HOUSEHOLD_GOAL_LABELS[code].length).toBeGreaterThan(0);
      expect(householdGoalLabel(code)).toBe(HOUSEHOLD_GOAL_LABELS[code]);
    }
    for (const code of SENSITIVE_GROUPS) {
      expect(SENSITIVE_GROUP_LABELS[code].length).toBeGreaterThan(0);
      expect(sensitiveGroupLabel(code)).toBe(SENSITIVE_GROUP_LABELS[code]);
    }
  });

  it('validates and normalizes goal/group lists consistently', () => {
    expect(
      parseHouseholdGoalList(['FAMILY_FOOD', ' family_food ', 'market_sale']),
    ).toEqual({
      ok: true,
      values: ['family_food', 'market_sale'],
    });
    expect(parseSensitiveGroupList(['Children', 'pregnant'])).toEqual({
      ok: true,
      values: ['children', 'pregnant'],
    });
    expect(parseHouseholdGoalList('market_sale')).toEqual({
      ok: false,
      error: { reason: 'not_array', field: 'goals' },
    });
    expect(parseHouseholdGoalList(['organic'])).toMatchObject({
      ok: false,
      error: {
        reason: 'invalid_item',
        field: 'goals',
        value: 'organic',
        allowed: HOUSEHOLD_GOALS,
      },
    });
    expect(parseSensitiveGroupList(['diabetes'])).toMatchObject({
      ok: false,
      error: {
        reason: 'invalid_item',
        field: 'sensitiveGroups',
        value: 'diabetes',
        allowed: SENSITIVE_GROUPS,
      },
    });
  });

  it('resolves UI labels and codes for capture/PWA edits', () => {
    expect(isHouseholdGoal('MARKET_SALE')).toBe(true);
    expect(isHouseholdGoal('organic')).toBe(false);
    expect(isSensitiveGroup('Children')).toBe(true);
    expect(isSensitiveGroup('diabetes')).toBe(false);
    expect(resolveHouseholdGoalInput('Bán ra thị trường')).toBe('market_sale');
    expect(resolveHouseholdGoalInput('safe_produce')).toBe('safe_produce');
    expect(resolveHouseholdGoalInput('không rõ')).toBeNull();
    expect(resolveSensitiveGroupInput('Phụ nữ mang thai')).toBe('pregnant');
    expect(resolveSensitiveGroupInput('trẻ nhỏ')).toBe('children');
    expect(resolveSensitiveGroupInput('khác')).toBeNull();
  });

  it('locks slot and Q_max decisions for onboarding/update', () => {
    expect(HOUSEHOLD_PROFILE_SLOTS.onboarding_conversation).toMatchObject({
      required: ['provinceCode', 'communeCode'],
      optional: ['displayName', 'goals', 'sensitiveGroups'],
      qMax: 3,
    });
    expect(HOUSEHOLD_PROFILE_SLOTS.update_household_profile).toMatchObject({
      required: [],
      optional: [
        'displayName',
        'provinceCode',
        'communeCode',
        'goals',
        'sensitiveGroups',
      ],
      requiresAtLeastOneField: true,
      qMax: 2,
    });
    expect(HOUSEHOLD_PROFILE_Q_MAX).toEqual({
      onboarding_conversation: 3,
      update_household_profile: 2,
    });
  });
});
