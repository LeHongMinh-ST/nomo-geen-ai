/**
 * Single source of truth for the HOUSEHOLD_PROFILE contract (issue #52).
 *
 * Imported by both the server and the PWA. Keep this module pure (no Nest,
 * Prisma, or Node imports) so the client bundle can load it safely.
 */

export const HOUSEHOLD_GOAL_CODES = {
  familyFood: 'family_food',
  marketSale: 'market_sale',
  safeProduce: 'safe_produce',
  costSaving: 'cost_saving',
} as const;

export type HouseholdGoal =
  (typeof HOUSEHOLD_GOAL_CODES)[keyof typeof HOUSEHOLD_GOAL_CODES];

export const HOUSEHOLD_GOALS = [
  HOUSEHOLD_GOAL_CODES.familyFood,
  HOUSEHOLD_GOAL_CODES.marketSale,
  HOUSEHOLD_GOAL_CODES.safeProduce,
  HOUSEHOLD_GOAL_CODES.costSaving,
] as const satisfies readonly HouseholdGoal[];

export const SENSITIVE_GROUP_CODES = {
  children: 'children',
  elderly: 'elderly',
  pregnant: 'pregnant',
} as const;

export type SensitiveGroup =
  (typeof SENSITIVE_GROUP_CODES)[keyof typeof SENSITIVE_GROUP_CODES];

export const SENSITIVE_GROUPS = [
  SENSITIVE_GROUP_CODES.children,
  SENSITIVE_GROUP_CODES.elderly,
  SENSITIVE_GROUP_CODES.pregnant,
] as const satisfies readonly SensitiveGroup[];

export const HOUSEHOLD_PROFILE_MAX_GOALS = HOUSEHOLD_GOALS.length;

export const HOUSEHOLD_GOAL_LABELS: Record<HouseholdGoal, string> = {
  [HOUSEHOLD_GOAL_CODES.familyFood]: 'Tự cung tự cấp',
  [HOUSEHOLD_GOAL_CODES.marketSale]: 'Bán ra thị trường',
  [HOUSEHOLD_GOAL_CODES.safeProduce]: 'Sản xuất an toàn',
  [HOUSEHOLD_GOAL_CODES.costSaving]: 'Tiết kiệm chi phí',
};

export const SENSITIVE_GROUP_LABELS: Record<SensitiveGroup, string> = {
  [SENSITIVE_GROUP_CODES.children]: 'Trẻ nhỏ',
  [SENSITIVE_GROUP_CODES.elderly]: 'Người cao tuổi',
  [SENSITIVE_GROUP_CODES.pregnant]: 'Phụ nữ mang thai',
};

export interface HouseholdProfileOption<T extends string> {
  value: T;
  label: string;
}

export const HOUSEHOLD_GOAL_OPTIONS: HouseholdProfileOption<HouseholdGoal>[] =
  HOUSEHOLD_GOALS.map((value) => ({
    value,
    label: HOUSEHOLD_GOAL_LABELS[value],
  }));

export const SENSITIVE_GROUP_OPTIONS: HouseholdProfileOption<SensitiveGroup>[] =
  SENSITIVE_GROUPS.map((value) => ({
    value,
    label: SENSITIVE_GROUP_LABELS[value],
  }));

export const HOUSEHOLD_PROFILE_FIELDS = [
  'displayName',
  'provinceCode',
  'communeCode',
  'goals',
  'sensitiveGroups',
] as const;

export type HouseholdProfileField = (typeof HOUSEHOLD_PROFILE_FIELDS)[number];

export const HOUSEHOLD_PROFILE_META_KEYS: Record<string, true> = {
  intent: true,
  rawText: true,
  targetId: true,
  baseVersion: true,
};

/**
 * Dialog contract settled in P0.1 (#52):
 * - onboarding requires location (province + commune) plus >= 1 separate
 *   PRODUCTION_UNIT; displayName/goals/sensitiveGroups are optional.
 * - update requires at least one changed field; every field is optional, but a
 *   location edit must send both provinceCode and communeCode.
 * - Q_max counts assistant questions per session for the household profile
 *   intent; reaching it stops asking and shows the confirmation card.
 */
export const HOUSEHOLD_PROFILE_SLOTS = {
  onboarding_conversation: {
    required: ['provinceCode', 'communeCode'],
    optional: ['displayName', 'goals', 'sensitiveGroups'],
    qMax: 3,
  },
  update_household_profile: {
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
  },
} as const;

export const HOUSEHOLD_PROFILE_Q_MAX = {
  onboarding_conversation: HOUSEHOLD_PROFILE_SLOTS.onboarding_conversation.qMax,
  update_household_profile:
    HOUSEHOLD_PROFILE_SLOTS.update_household_profile.qMax,
} as const;

export type HouseholdCodeField = 'goals' | 'sensitiveGroups';

export interface HouseholdListValidationError {
  reason: 'not_array' | 'invalid_item' | 'too_many';
  field: HouseholdCodeField;
  value?: unknown;
  allowed?: readonly string[];
  max?: number;
}

export type HouseholdListValidationResult<T extends string> =
  | { ok: true; values: T[] }
  | { ok: false; error: HouseholdListValidationError };

function validateCodeList<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  field: HouseholdCodeField,
  max?: number,
): HouseholdListValidationResult<T> {
  if (!Array.isArray(raw)) {
    return { ok: false, error: { reason: 'not_array', field } };
  }
  const result: T[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      return {
        ok: false,
        error: {
          reason: 'invalid_item',
          field,
          value: item,
          allowed,
        },
      };
    }
    const normalized = item.trim().toLowerCase() as T;
    if (!allowed.includes(normalized)) {
      return {
        ok: false,
        error: {
          reason: 'invalid_item',
          field,
          value: item,
          allowed,
        },
      };
    }
    if (!result.includes(normalized)) result.push(normalized);
  }
  if (max !== undefined && result.length > max) {
    return {
      ok: false,
      error: { reason: 'too_many', field, max },
    };
  }
  return { ok: true, values: result };
}

export function parseHouseholdGoalList(
  raw: unknown,
): HouseholdListValidationResult<HouseholdGoal> {
  return validateCodeList(
    raw,
    HOUSEHOLD_GOALS,
    'goals',
    HOUSEHOLD_PROFILE_MAX_GOALS,
  );
}

export function parseSensitiveGroupList(
  raw: unknown,
): HouseholdListValidationResult<SensitiveGroup> {
  return validateCodeList(raw, SENSITIVE_GROUPS, 'sensitiveGroups');
}

export function isHouseholdGoal(value: unknown): value is HouseholdGoal {
  return (
    typeof value === 'string' &&
    (HOUSEHOLD_GOALS as readonly string[]).includes(value.trim().toLowerCase())
  );
}

export function isSensitiveGroup(value: unknown): value is SensitiveGroup {
  return (
    typeof value === 'string' &&
    (SENSITIVE_GROUPS as readonly string[]).includes(value.trim().toLowerCase())
  );
}

export function householdGoalLabel(value: string): string {
  const normalized = value.trim().toLowerCase();
  return isHouseholdGoal(normalized)
    ? HOUSEHOLD_GOAL_LABELS[normalized]
    : value;
}

export function sensitiveGroupLabel(value: string): string {
  const normalized = value.trim().toLowerCase();
  return isSensitiveGroup(normalized)
    ? SENSITIVE_GROUP_LABELS[normalized]
    : value;
}

function resolveOptionInput<T extends string>(
  input: string,
  codes: readonly T[],
  labels: Record<T, string>,
): T | null {
  const normalized = input.trim().toLowerCase();
  if (!normalized) return null;
  const byCode = codes.find((code) => code.toLowerCase() === normalized);
  if (byCode) return byCode;
  return (
    codes.find((code) => labels[code].toLowerCase() === normalized) ?? null
  );
}

export function resolveHouseholdGoalInput(input: string): HouseholdGoal | null {
  return resolveOptionInput(input, HOUSEHOLD_GOALS, HOUSEHOLD_GOAL_LABELS);
}

export function resolveSensitiveGroupInput(
  input: string,
): SensitiveGroup | null {
  return resolveOptionInput(input, SENSITIVE_GROUPS, SENSITIVE_GROUP_LABELS);
}

/**
 * Versioned intent/slot/question contract (issue #53 / P0.2).
 *
 * The constants below are the single source of truth for the
 * `onboarding_conversation` and `update_household_profile` dialogue contract.
 * They are pure data (no Node/Nest imports) so the server and PWA share the
 * exact same schema version, questions, chips and error copy.
 */
export const HOUSEHOLD_PROFILE_SCHEMA_VERSION = 'household_profile@1' as const;

export const HOUSEHOLD_PROFILE_INTENT_CODES = [
  'onboarding_conversation',
  'update_household_profile',
] as const;

export type HouseholdProfileIntentCode =
  (typeof HOUSEHOLD_PROFILE_INTENT_CODES)[number];

export const HOUSEHOLD_PROFILE_MAX_CHIPS = 4;

export const HOUSEHOLD_PROFILE_SOURCE_PRIORITY = [
  'user_chip',
  'user_voice',
  'user_text',
  'photo_ocr',
  'context',
  'default',
] as const;

export type HouseholdProfileSlotType =
  | 'enum'
  | 'entity_ref(species)'
  | 'date'
  | 'quantity(value+unit)'
  | 'text_short';

export interface HouseholdProfileQuestionTemplate {
  question: string;
  chip_source: 'static' | 'vn_admin_location_pair' | 'species_catalog' | 'none';
  chips: readonly { value: string; label: string }[];
  max_chips: number;
  allow_skip: boolean;
}

export const HOUSEHOLD_PROFILE_QUESTION_TEMPLATES = {
  householdLocation: {
    question: 'Bạn ở tỉnh/thành và xã/phường nào ạ?',
    chip_source: 'vn_admin_location_pair',
    chips: [],
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
  householdProfileUpdate: {
    question: 'Bạn muốn sửa thông tin nào của hồ sơ hộ?',
    chip_source: 'static',
    chips: [
      { value: 'displayName', label: 'Họ tên' },
      { value: 'location', label: 'Nơi ở' },
      { value: 'goals', label: 'Mục tiêu' },
      { value: 'sensitiveGroups', label: 'Nhóm cần chú ý' },
    ],
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
  displayName: {
    question: 'Tên hiển thị của hộ là gì ạ?',
    chip_source: 'none',
    chips: [],
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
  goals: {
    question: 'Hộ mình muốn hướng tới mục tiêu nào ạ?',
    chip_source: 'static',
    chips: HOUSEHOLD_GOAL_OPTIONS,
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
  sensitiveGroups: {
    question: 'Trong nhà có ai cần chú ý khi dùng thuốc hoặc bón phân không ạ?',
    chip_source: 'static',
    chips: SENSITIVE_GROUP_OPTIONS,
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
  species: {
    question: 'Bạn muốn trồng cây gì hoặc nuôi con gì?',
    chip_source: 'species_catalog',
    chips: [],
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
  productionStart: {
    question: 'Bạn bắt đầu trồng hoặc nuôi từ khi nào ạ?',
    chip_source: 'static',
    chips: [
      { value: 'today', label: 'Hôm nay' },
      { value: 'yesterday', label: 'Hôm qua' },
      { value: 'last_week', label: 'Khoảng 1 tuần trước' },
    ],
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
  productionScale: {
    question:
      'Bạn trồng hoặc nuôi quy mô khoảng bao nhiêu ạ? (diện tích hoặc số con)',
    chip_source: 'static',
    chips: [
      { value: '~10 m²', label: '~10 m²' },
      { value: '~20 m²', label: '~20 m²' },
      { value: '~50 m²', label: '~50 m²' },
    ],
    max_chips: HOUSEHOLD_PROFILE_MAX_CHIPS,
    allow_skip: true,
  },
} as const satisfies Record<string, HouseholdProfileQuestionTemplate>;

export type HouseholdProfileQuestionTemplateKey =
  keyof typeof HOUSEHOLD_PROFILE_QUESTION_TEMPLATES;

export const HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES = {
  q_max: 2,
  questions: [
    'Bạn đang trồng cây gì hoặc nuôi con gì ạ?',
    'Bạn trồng hoặc nuôi được bao lâu rồi ạ?',
  ],
  allow_skip: true,
  answer_without_commit: true,
} as const;

export interface HouseholdProfileSlotSchema {
  code: string;
  entity_type: 'HOUSEHOLD_PROFILE' | 'PRODUCTION_UNIT';
  entity_path: string;
  type: HouseholdProfileSlotType;
  required_commit: boolean;
  required_safety: boolean;
  recommended: boolean;
  weight: number;
  allow_skip: boolean;
  validators: readonly string[];
  depends_on: readonly string[];
  invalidate_on_change: readonly string[];
  source_priority: readonly string[];
  question_template: HouseholdProfileQuestionTemplateKey;
}

/**
 * HOUSEHOLD_PROFILE has no safety-critical capture slot: sensitiveGroups only
 * tunes warning wording/withholding breakdowns and is never safety evidence.
 * Every missing-slot question keeps a skip option (BR-CV-05); required slots
 * still cannot be fabricated or committed without a real value.
 */
function householdSlot(
  slot: Omit<
    HouseholdProfileSlotSchema,
    'required_safety' | 'allow_skip' | 'source_priority'
  >,
): HouseholdProfileSlotSchema {
  return {
    ...slot,
    required_safety: false,
    allow_skip: true,
    source_priority: HOUSEHOLD_PROFILE_SOURCE_PRIORITY,
  };
}

const HOUSEHOLD_ONBOARDING_SLOTS: readonly HouseholdProfileSlotSchema[] = [
  householdSlot({
    code: 'provinceCode',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'provinceCode',
    type: 'enum',
    required_commit: true,
    recommended: false,
    weight: 1,
    validators: ['province_catalog_code', 'code_2_10_uppercase'],
    depends_on: [],
    invalidate_on_change: ['communeCode', 'weatherContext'],
    question_template: 'householdLocation',
  }),
  householdSlot({
    code: 'communeCode',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'communeCode',
    type: 'enum',
    required_commit: true,
    recommended: false,
    weight: 1,
    validators: ['commune_catalog_code', 'province_commune_pair'],
    depends_on: ['provinceCode'],
    invalidate_on_change: ['weatherContext', 'seasonContext'],
    question_template: 'householdLocation',
  }),
  householdSlot({
    code: 'species',
    entity_type: 'PRODUCTION_UNIT',
    entity_path: 'speciesId|speciesLabel',
    type: 'entity_ref(species)',
    required_commit: true,
    recommended: false,
    weight: 1,
    validators: [
      'species_catalog_or_unverified_label',
      'at_least_one_production_unit',
    ],
    depends_on: ['provinceCode', 'communeCode'],
    invalidate_on_change: ['variety', 'plantingMethod', 'carePreview'],
    question_template: 'species',
  }),
  householdSlot({
    code: 'productionStart',
    entity_type: 'PRODUCTION_UNIT',
    entity_path: 'startDate|growthStage',
    type: 'date',
    required_commit: true,
    recommended: false,
    weight: 1,
    validators: ['date_or_growth_stage', 'not_in_future'],
    depends_on: ['species'],
    invalidate_on_change: ['carePreview', 'reminders'],
    question_template: 'productionStart',
  }),
  householdSlot({
    code: 'productionScale',
    entity_type: 'PRODUCTION_UNIT',
    entity_path: 'areaM2|initialCount',
    type: 'quantity(value+unit)',
    required_commit: false,
    recommended: true,
    weight: 0.5,
    validators: ['positive_decimal', 'unit_by_domain'],
    depends_on: ['species'],
    invalidate_on_change: ['plantCountEstimate', 'careQuantityPreview'],
    question_template: 'productionScale',
  }),
  householdSlot({
    code: 'displayName',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'displayName',
    type: 'text_short',
    required_commit: false,
    recommended: false,
    weight: 0.2,
    validators: ['trim', 'length_1_160'],
    depends_on: [],
    invalidate_on_change: [],
    question_template: 'displayName',
  }),
  householdSlot({
    code: 'goals',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'goals',
    type: 'enum',
    required_commit: false,
    recommended: true,
    weight: 0.5,
    validators: ['enum_household_goal', 'max_4', 'dedupe'],
    depends_on: [],
    invalidate_on_change: ['recommendationWeights', 'safetyWarningTone'],
    question_template: 'goals',
  }),
  householdSlot({
    code: 'sensitiveGroups',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'sensitiveGroups',
    type: 'enum',
    required_commit: false,
    recommended: true,
    weight: 0.5,
    validators: ['enum_sensitive_group', 'dedupe'],
    depends_on: [],
    invalidate_on_change: ['safetyWarningTone', 'withholdingBreakdown'],
    question_template: 'sensitiveGroups',
  }),
];

const HOUSEHOLD_UPDATE_SLOTS: readonly HouseholdProfileSlotSchema[] = [
  householdSlot({
    code: 'displayName',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'displayName',
    type: 'text_short',
    required_commit: false,
    recommended: false,
    weight: 0.2,
    validators: ['trim', 'length_1_160'],
    depends_on: [],
    invalidate_on_change: [],
    question_template: 'displayName',
  }),
  householdSlot({
    code: 'provinceCode',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'provinceCode',
    type: 'enum',
    required_commit: false,
    recommended: false,
    weight: 0.8,
    validators: ['province_catalog_code', 'code_2_10_uppercase'],
    depends_on: [],
    invalidate_on_change: ['communeCode', 'weatherContext'],
    question_template: 'householdLocation',
  }),
  householdSlot({
    code: 'communeCode',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'communeCode',
    type: 'enum',
    required_commit: false,
    recommended: false,
    weight: 0.8,
    validators: ['commune_catalog_code', 'province_commune_pair'],
    depends_on: ['provinceCode'],
    invalidate_on_change: ['weatherContext', 'seasonContext'],
    question_template: 'householdLocation',
  }),
  householdSlot({
    code: 'goals',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'goals',
    type: 'enum',
    required_commit: false,
    recommended: true,
    weight: 0.5,
    validators: ['enum_household_goal', 'max_4', 'dedupe'],
    depends_on: [],
    invalidate_on_change: ['recommendationWeights', 'safetyWarningTone'],
    question_template: 'goals',
  }),
  householdSlot({
    code: 'sensitiveGroups',
    entity_type: 'HOUSEHOLD_PROFILE',
    entity_path: 'sensitiveGroups',
    type: 'enum',
    required_commit: false,
    recommended: true,
    weight: 0.5,
    validators: ['enum_sensitive_group', 'dedupe'],
    depends_on: [],
    invalidate_on_change: ['safetyWarningTone', 'withholdingBreakdown'],
    question_template: 'sensitiveGroups',
  }),
];

export const HOUSEHOLD_PROFILE_CONFIRMATION_TEMPLATES = {
  updatePrefix: 'Cập nhật hồ sơ hộ',
  bundlePrefix: 'Bạn xác nhận lưu',
  fieldLabels: {
    displayName: 'họ tên',
    location: 'địa bàn',
    goals: 'mục tiêu',
    sensitiveGroups: 'nhóm cần chú ý',
  },
} as const;

export const HOUSEHOLD_PROFILE_ERRORS = {
  invalidGoal: {
    code: 'INVALID_HOUSEHOLD_GOAL',
    message: 'Mục tiêu hộ không hợp lệ.',
  },
  tooManyGoals: {
    code: 'TOO_MANY_HOUSEHOLD_GOALS',
    message: 'Mục tiêu hộ vượt quá giới hạn.',
  },
  invalidSensitiveGroup: {
    code: 'INVALID_SENSITIVE_GROUP',
    message: 'Nhóm người cần chú ý không hợp lệ.',
  },
  invalidField: {
    code: 'INVALID_HOUSEHOLD_PROFILE_FIELD',
    message:
      'Trường hồ sơ hộ không hợp lệ (chỉ lưu tỉnh/xã, không lưu quận/huyện hay tọa độ thô).',
  },
  invalidDisplayNameType: {
    code: 'INVALID_DISPLAY_NAME',
    message: 'Tên hiển thị không hợp lệ.',
  },
  invalidDisplayNameLength: {
    code: 'INVALID_DISPLAY_NAME',
    message: 'Tên hiển thị cần từ 1 đến 160 ký tự.',
  },
  locationPairRequired: {
    code: 'INVALID_LOCATION',
    message: 'Cần gửi đủ mã tỉnh và mã xã.',
  },
  locationCodeInvalid: {
    code: 'INVALID_LOCATION',
    message: 'Mã tỉnh/xã không hợp lệ.',
  },
  emptyProfile: {
    code: 'HOUSEHOLD_PROFILE_EMPTY',
    message: 'Cần ít nhất một trường hồ sơ để cập nhật.',
  },
  locationRequired: {
    code: 'HOUSEHOLD_LOCATION_REQUIRED',
    message: 'Hồ sơ hộ cần tỉnh/thành và xã/phường.',
  },
  locationNotFound: {
    code: 'LOCATION_NOT_FOUND',
    message:
      'Không tìm thấy tỉnh/xã này trong danh mục. Bạn thử nói rõ tỉnh và xã/phường.',
  },
  entityTypeMismatch: {
    code: 'ENTITY_TYPE_MISMATCH',
    message: 'Hồ sơ hộ cần loại thực thể HOUSEHOLD_PROFILE.',
  },
  operationMismatch: {
    code: 'OPERATION_MISMATCH',
    message: 'Hồ sơ hộ chỉ hỗ trợ cập nhật hộ hiện tại.',
  },
} as const;

export interface HouseholdProfileIntentSchema {
  intent_code: HouseholdProfileIntentCode;
  schema_version: typeof HOUSEHOLD_PROFILE_SCHEMA_VERSION;
  target_entity: 'HOUSEHOLD_PROFILE';
  operation: 'UPDATE';
  bundle_entities: readonly string[];
  related_intents: readonly string[];
  slots: readonly HouseholdProfileSlotSchema[];
  q_max: number;
  required_commit_slots: readonly string[];
  mandatory_questions: readonly string[];
  recommended_questions: readonly string[];
  requires_at_least_one_changed_field: boolean;
  reject_code?: string;
  allow_use_now?: boolean;
  use_now_q_max?: number;
  stop_rules: readonly string[];
  examples: readonly string[];
  negative_examples: readonly string[];
}

export const HOUSEHOLD_PROFILE_INTENTS = {
  onboarding_conversation: {
    intent_code: 'onboarding_conversation',
    schema_version: HOUSEHOLD_PROFILE_SCHEMA_VERSION,
    target_entity: 'HOUSEHOLD_PROFILE',
    operation: 'UPDATE',
    bundle_entities: [
      'HOUSEHOLD_PROFILE',
      'FARM_PROFILE',
      'FARM',
      'SITE',
      'PRODUCTION_UNIT',
      'EVENT_LOG',
    ],
    related_intents: [
      'declare_farm_profile',
      'update_farm_profile',
      'create_crop_planting',
    ],
    slots: HOUSEHOLD_ONBOARDING_SLOTS,
    q_max: HOUSEHOLD_PROFILE_Q_MAX.onboarding_conversation,
    required_commit_slots: [
      'provinceCode',
      'communeCode',
      'species',
      'productionStart',
    ],
    mandatory_questions: ['householdLocation', 'species', 'productionStart'],
    recommended_questions: ['productionScale', 'goals', 'sensitiveGroups'],
    requires_at_least_one_changed_field: false,
    allow_use_now: true,
    use_now_q_max: HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.q_max,
    stop_rules: [
      'stop_asking_at_q_max',
      'deferred_optional_slots_not_reasked',
      'missing_location_or_unit_keeps_draft_clarify_without_commit',
      'use_now_answers_after_at_most_two_questions_without_commit',
    ],
    examples: [
      'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình, diện tích 20 m2',
    ],
    negative_examples: ['Để sau', 'Vườn nhà tôi ở đâu?'],
  },
  update_household_profile: {
    intent_code: 'update_household_profile',
    schema_version: HOUSEHOLD_PROFILE_SCHEMA_VERSION,
    target_entity: 'HOUSEHOLD_PROFILE',
    operation: 'UPDATE',
    bundle_entities: ['HOUSEHOLD_PROFILE'],
    related_intents: [
      'declare_farm_profile',
      'update_farm_profile',
      'create_crop_planting',
    ],
    slots: HOUSEHOLD_UPDATE_SLOTS,
    q_max: HOUSEHOLD_PROFILE_Q_MAX.update_household_profile,
    required_commit_slots: [],
    mandatory_questions: [],
    recommended_questions: [],
    requires_at_least_one_changed_field: true,
    reject_code: HOUSEHOLD_PROFILE_ERRORS.emptyProfile.code,
    stop_rules: [
      'ask_only_changed_fields',
      'no_changed_field_rejects_with_HOUSEHOLD_PROFILE_EMPTY',
      'deferred_fields_omitted',
      'stop_asking_at_q_max',
    ],
    examples: ['Nhà tôi có trẻ nhỏ, muốn bán ra thị trường'],
    negative_examples: [
      'Tôi muốn sửa thông tin cá nhân',
      'Mục tiêu của tôi là gì?',
    ],
  },
} as const satisfies Record<
  HouseholdProfileIntentCode,
  HouseholdProfileIntentSchema
>;

export const HOUSEHOLD_PROFILE_BEHAVIOR = {
  schema_version: HOUSEHOLD_PROFILE_SCHEMA_VERSION,
  session: {
    reuse_existing_capture_session: true,
    state_machine: 'CAPTURE_STATES',
    session_type: 'CAPTURE_SESSION',
    bundle_in_single_confirmation_card: true,
    atomic_commit: true,
  },
  onboarding: {
    intent_code: 'onboarding_conversation',
    q_max: HOUSEHOLD_PROFILE_INTENTS.onboarding_conversation.q_max,
    mandatory_questions:
      HOUSEHOLD_PROFILE_INTENTS.onboarding_conversation.mandatory_questions,
    block_commit_without_location: true,
    block_commit_without_production_unit: true,
    allow_use_now_without_commit: true,
    use_now_q_max: HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.q_max,
  },
  update: {
    intent_code: 'update_household_profile',
    q_max: HOUSEHOLD_PROFILE_INTENTS.update_household_profile.q_max,
    ask_only_changed_fields: true,
    reject_without_change: true,
    reject_code: HOUSEHOLD_PROFILE_ERRORS.emptyProfile.code,
  },
  mixed_declaration_and_knowledge: {
    rule: 'BR-CV-19',
    order: [
      'answer_knowledge',
      'open_or_update_draft',
      'separate_confirmation',
    ],
    never_mix_unconfirmed_data_into_safety_conclusion: true,
    safety_actions_route_to: 'input_application_precheck',
  },
  related_intents: [
    'declare_farm_profile',
    'update_farm_profile',
    'create_crop_planting',
  ],
  bundle_policy: {
    single_confirmation_card: true,
    atomic_commit: true,
    household_profile_holds_species_or_season: false,
  },
} as const;

export function describeHouseholdProfilePayload(
  payload: Record<string, unknown>,
): string {
  const details: string[] = [];
  if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
    details.push(`họ tên ${payload.displayName.trim()}`);
  }
  if (
    typeof payload.provinceCode === 'string' &&
    typeof payload.communeCode === 'string'
  ) {
    details.push(`địa bàn ${payload.provinceCode}/${payload.communeCode}`);
  }
  if (Array.isArray(payload.goals) && payload.goals.length > 0) {
    details.push(
      `mục tiêu ${payload.goals.map((goal) => householdGoalLabel(String(goal)).toLowerCase()).join(', ')}`,
    );
  }
  if (
    Array.isArray(payload.sensitiveGroups) &&
    payload.sensitiveGroups.length > 0
  ) {
    details.push(
      `nhóm cần chú ý ${payload.sensitiveGroups.map((group) => sensitiveGroupLabel(String(group)).toLowerCase()).join(', ')}`,
    );
  }
  return `${HOUSEHOLD_PROFILE_CONFIRMATION_TEMPLATES.updatePrefix}${details.length ? `: ${details.join(', ')}` : ''}.`;
}
