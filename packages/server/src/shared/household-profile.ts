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
