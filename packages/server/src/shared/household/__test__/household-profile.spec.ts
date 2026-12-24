import { describe, expect, it } from 'vitest';
import { ALLOWED_CAPTURE_INTENTS } from '../../../modules/capture/domain/capture.types.js';
import { CANONICAL_INTENTS } from '../../../platform/ai-gateway/domain/intent.js';
import {
  describeHouseholdProfilePayload,
  HOUSEHOLD_GOAL_CODES,
  HOUSEHOLD_GOAL_LABELS,
  HOUSEHOLD_GOAL_OPTIONS,
  HOUSEHOLD_GOALS,
  HOUSEHOLD_PROFILE_BEHAVIOR,
  HOUSEHOLD_PROFILE_ERRORS,
  HOUSEHOLD_PROFILE_INTENT_CODES,
  HOUSEHOLD_PROFILE_INTENTS,
  HOUSEHOLD_PROFILE_MAX_CHIPS,
  HOUSEHOLD_PROFILE_MAX_GOALS,
  HOUSEHOLD_PROFILE_Q_MAX,
  HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
  HOUSEHOLD_PROFILE_SCHEMA_VERSION,
  HOUSEHOLD_PROFILE_SLOTS,
  HOUSEHOLD_PROFILE_SOURCE_PRIORITY,
  HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES,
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

  it('locks the versioned intent contract, targets and behavior for P0.2', () => {
    expect(HOUSEHOLD_PROFILE_SCHEMA_VERSION).toBe('household_profile@1');
    expect(HOUSEHOLD_PROFILE_INTENT_CODES).toEqual([
      'onboarding_conversation',
      'update_household_profile',
    ]);
    for (const code of HOUSEHOLD_PROFILE_INTENT_CODES) {
      expect(CANONICAL_INTENTS).toContain(code);
      expect(ALLOWED_CAPTURE_INTENTS).toContain(code);
      const schema = HOUSEHOLD_PROFILE_INTENTS[code];
      expect(schema.intent_code).toBe(code);
      expect(schema.schema_version).toBe(HOUSEHOLD_PROFILE_SCHEMA_VERSION);
      expect(schema.target_entity).toBe('HOUSEHOLD_PROFILE');
      expect(schema.operation).toBe('UPDATE');
      expect(schema.q_max).toBe(HOUSEHOLD_PROFILE_Q_MAX[code]);
      expect(schema.related_intents).toEqual(
        expect.arrayContaining([
          'declare_farm_profile',
          'update_farm_profile',
          'create_crop_planting',
        ]),
      );
    }
    const onboarding = HOUSEHOLD_PROFILE_INTENTS.onboarding_conversation;
    expect(onboarding.bundle_entities).toEqual(
      expect.arrayContaining([
        'HOUSEHOLD_PROFILE',
        'FARM_PROFILE',
        'PRODUCTION_UNIT',
      ]),
    );
    expect(HOUSEHOLD_PROFILE_INTENTS.update_household_profile.reject_code).toBe(
      'HOUSEHOLD_PROFILE_EMPTY',
    );
    expect(HOUSEHOLD_PROFILE_BEHAVIOR.session).toMatchObject({
      reuse_existing_capture_session: true,
      session_type: 'CAPTURE_SESSION',
      bundle_in_single_confirmation_card: true,
      atomic_commit: true,
    });
    expect(
      HOUSEHOLD_PROFILE_BEHAVIOR.mixed_declaration_and_knowledge,
    ).toMatchObject({
      rule: 'BR-CV-19',
      order: [
        'answer_knowledge',
        'open_or_update_draft',
        'separate_confirmation',
      ],
      never_mix_unconfirmed_data_into_safety_conclusion: true,
    });
    expect(HOUSEHOLD_PROFILE_BEHAVIOR.update).toMatchObject({
      ask_only_changed_fields: true,
      reject_without_change: true,
      reject_code: 'HOUSEHOLD_PROFILE_EMPTY',
    });
    expect(HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES).toMatchObject({
      q_max: 2,
      answer_without_commit: true,
    });
    expect(HOUSEHOLD_PROFILE_BEHAVIOR.onboarding.use_now_q_max).toBe(2);
  });

  it('defines every slot schema field and <=4-chip versioned question template', () => {
    for (const schema of Object.values(HOUSEHOLD_PROFILE_INTENTS)) {
      for (const slot of schema.slots) {
        expect(slot.code).toEqual(expect.any(String));
        expect(['HOUSEHOLD_PROFILE', 'PRODUCTION_UNIT']).toContain(
          slot.entity_type,
        );
        expect(slot.entity_path.length).toBeGreaterThan(0);
        expect(slot.type).toEqual(expect.any(String));
        expect(slot.required_commit).toEqual(expect.any(Boolean));
        expect(slot.required_safety).toBe(false);
        expect(slot.recommended).toEqual(expect.any(Boolean));
        expect(slot.weight).toBeGreaterThan(0);
        expect(slot.allow_skip).toBe(true);
        expect(slot.validators.length).toBeGreaterThan(0);
        expect(Array.isArray(slot.depends_on)).toBe(true);
        expect(Array.isArray(slot.invalidate_on_change)).toBe(true);
        expect(slot.source_priority).toEqual([
          ...HOUSEHOLD_PROFILE_SOURCE_PRIORITY,
        ]);
        const template =
          HOUSEHOLD_PROFILE_QUESTION_TEMPLATES[slot.question_template];
        expect(template).toBeTruthy();
        expect(template.question.trim().length).toBeGreaterThan(0);
        expect(template.max_chips).toBeLessThanOrEqual(
          HOUSEHOLD_PROFILE_MAX_CHIPS,
        );
        expect(template.chips.length).toBeLessThanOrEqual(template.max_chips);
        expect(template.allow_skip).toBe(true);
      }
    }
    for (const template of Object.values(
      HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
    )) {
      expect(template.chips.length).toBeLessThanOrEqual(
        HOUSEHOLD_PROFILE_MAX_CHIPS,
      );
      expect(template.max_chips).toBeLessThanOrEqual(
        HOUSEHOLD_PROFILE_MAX_CHIPS,
      );
    }
    expect(HOUSEHOLD_PROFILE_QUESTION_TEMPLATES.goals.chips).toHaveLength(4);
    expect(
      HOUSEHOLD_PROFILE_QUESTION_TEMPLATES.sensitiveGroups.chips,
    ).toHaveLength(3);
  });

  it('keeps mandatory questions and slot lists aligned with BR-OB-03/06', () => {
    const onboarding = HOUSEHOLD_PROFILE_INTENTS.onboarding_conversation;
    expect(
      onboarding.slots
        .filter((slot) => slot.entity_type === 'HOUSEHOLD_PROFILE')
        .filter((slot) => slot.required_commit)
        .map((slot) => slot.code),
    ).toEqual(HOUSEHOLD_PROFILE_SLOTS.onboarding_conversation.required);
    expect(
      onboarding.slots
        .filter((slot) => slot.entity_type === 'HOUSEHOLD_PROFILE')
        .filter((slot) => !slot.required_commit)
        .map((slot) => slot.code),
    ).toEqual(HOUSEHOLD_PROFILE_SLOTS.onboarding_conversation.optional);
    expect(onboarding.required_commit_slots).toEqual(
      expect.arrayContaining([
        'provinceCode',
        'communeCode',
        'species',
        'productionStart',
      ]),
    );
    expect(onboarding.mandatory_questions).toEqual([
      'householdLocation',
      'species',
      'productionStart',
    ]);
    expect(onboarding.mandatory_questions.length).toBeLessThanOrEqual(
      onboarding.q_max,
    );
    for (const key of onboarding.mandatory_questions) {
      expect(key in HOUSEHOLD_PROFILE_QUESTION_TEMPLATES).toBe(true);
    }
    expect(onboarding.mandatory_questions).toContain('householdLocation');

    const update = HOUSEHOLD_PROFILE_INTENTS.update_household_profile;
    expect(update.slots.filter((slot) => slot.required_commit)).toEqual([]);
    expect(update.slots.map((slot) => slot.code)).toEqual(
      HOUSEHOLD_PROFILE_SLOTS.update_household_profile.optional,
    );
    expect(update.requires_at_least_one_changed_field).toBe(true);
    expect(update.mandatory_questions).toEqual([]);
    expect(update.reject_code).toBe('HOUSEHOLD_PROFILE_EMPTY');
  });

  it('ships approved confirmation and error copy from the same contract', () => {
    expect(
      describeHouseholdProfilePayload({
        displayName: ' Lan ',
        provinceCode: '01',
        communeCode: '00004',
        goals: ['market_sale', 'family_food'],
        sensitiveGroups: ['children'],
      }),
    ).toBe(
      'Cập nhật hồ sơ hộ: họ tên Lan, địa bàn 01/00004, mục tiêu bán ra thị trường, tự cung tự cấp, nhóm cần chú ý trẻ nhỏ.',
    );
    expect(HOUSEHOLD_PROFILE_ERRORS.emptyProfile).toEqual({
      code: 'HOUSEHOLD_PROFILE_EMPTY',
      message: 'Cần ít nhất một trường hồ sơ để cập nhật.',
    });
    expect(HOUSEHOLD_PROFILE_ERRORS.locationRequired.message).toMatch(
      /tỉnh\/thành và xã\/phường/,
    );
    expect(
      HOUSEHOLD_PROFILE_QUESTION_TEMPLATES.householdLocation.question,
    ).toMatch(/tỉnh\/thành và xã\/phường/i);
    expect(
      HOUSEHOLD_PROFILE_QUESTION_TEMPLATES.householdProfileUpdate.question,
    ).toMatch(/muốn sửa thông tin nào/i);
  });
});
