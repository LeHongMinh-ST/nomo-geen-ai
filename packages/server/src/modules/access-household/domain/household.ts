import type {
  Account,
  AccountRole,
  AuthSession,
  Consent,
  ConsentType,
  Household,
} from '@prisma/client';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';

export const TEXT_SCALES = ['normal', 'large'] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

/** Canonical household profile codes shared by onboarding/update capture and API. */
export const HOUSEHOLD_GOALS = [
  'family_food',
  'market_sale',
  'safe_produce',
  'cost_saving',
] as const;
export type HouseholdGoal = (typeof HOUSEHOLD_GOALS)[number];

export const SENSITIVE_GROUPS = ['children', 'elderly', 'pregnant'] as const;
export type SensitiveGroup = (typeof SENSITIVE_GROUPS)[number];

export const HOUSEHOLD_PROFILE_MAX_GOALS = 4;

export const HOUSEHOLD_PROFILE_FIELDS = [
  'displayName',
  'provinceCode',
  'communeCode',
  'goals',
  'sensitiveGroups',
] as const;

export const HOUSEHOLD_PROFILE_META_KEYS: Record<string, true> = {
  intent: true,
  rawText: true,
  targetId: true,
  baseVersion: true,
};

export interface HouseholdProfilePatch {
  displayName?: string;
  provinceCode?: string;
  communeCode?: string;
  goals?: string[];
  sensitiveGroups?: string[];
}

function normalizeCodeList(
  raw: unknown,
  allowed: readonly string[],
  code: string,
  message: string,
): string[] {
  if (!Array.isArray(raw)) {
    throw badRequest(code, message);
  }
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw badRequest(code, message);
    }
    const normalized = item.trim().toLowerCase();
    if (!allowed.includes(normalized)) {
      throw badRequest(code, message, { value: item, allowed });
    }
    if (!result.includes(normalized)) result.push(normalized);
  }
  return result;
}

export function normalizeHouseholdGoals(raw: unknown): string[] {
  const goals = normalizeCodeList(
    raw,
    HOUSEHOLD_GOALS,
    'INVALID_HOUSEHOLD_GOAL',
    'Mục tiêu hộ không hợp lệ.',
  );
  if (goals.length > HOUSEHOLD_PROFILE_MAX_GOALS) {
    throw badRequest(
      'TOO_MANY_HOUSEHOLD_GOALS',
      'Mục tiêu hộ vượt quá giới hạn.',
    );
  }
  return goals;
}

export function normalizeSensitiveGroups(raw: unknown): string[] {
  return normalizeCodeList(
    raw,
    SENSITIVE_GROUPS,
    'INVALID_SENSITIVE_GROUP',
    'Nhóm người cần chú ý không hợp lệ.',
  );
}

export function normalizeHouseholdProfilePatch(
  input: Record<string, unknown>,
): HouseholdProfilePatch {
  const raw = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  );
  const allowed = new Set<string>([
    ...HOUSEHOLD_PROFILE_FIELDS,
    ...Object.keys(HOUSEHOLD_PROFILE_META_KEYS),
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) {
      throw badRequest(
        'INVALID_HOUSEHOLD_PROFILE_FIELD',
        'Trường hồ sơ hộ không hợp lệ (chỉ lưu tỉnh/xã, không lưu quận/huyện hay tọa độ thô).',
        { field: key },
      );
    }
  }
  const patch: HouseholdProfilePatch = {};
  if (Object.hasOwn(raw, 'displayName')) {
    if (typeof raw.displayName !== 'string') {
      throw badRequest('INVALID_DISPLAY_NAME', 'Tên hiển thị không hợp lệ.');
    }
    patch.displayName = assertDisplayName(raw.displayName);
  }
  const hasProvince = Object.hasOwn(raw, 'provinceCode');
  const hasCommune = Object.hasOwn(raw, 'communeCode');
  if (hasProvince !== hasCommune) {
    throw badRequest('INVALID_LOCATION', 'Cần gửi đủ mã tỉnh và mã xã.');
  }
  if (hasProvince && hasCommune) {
    const location = validateLocation(
      String(raw.provinceCode ?? ''),
      String(raw.communeCode ?? ''),
    );
    patch.provinceCode = location.provinceCode;
    patch.communeCode = location.communeCode;
  }
  if (Object.hasOwn(raw, 'goals')) {
    patch.goals = normalizeHouseholdGoals(raw.goals);
  }
  if (Object.hasOwn(raw, 'sensitiveGroups')) {
    patch.sensitiveGroups = normalizeSensitiveGroups(raw.sensitiveGroups);
  }
  if (Object.keys(patch).length === 0) {
    throw badRequest(
      'HOUSEHOLD_PROFILE_EMPTY',
      'Cần ít nhất một trường hồ sơ để cập nhật.',
    );
  }
  return patch;
}

/** Legacy safetyProfile.groups -> canonical sensitiveGroups. */
export function sensitiveGroupsFromSafetyProfile(
  value: Record<string, unknown> | null | undefined,
): string[] | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const groups = value.groups;
  if (!Array.isArray(groups)) return undefined;
  const valid = groups
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => (SENSITIVE_GROUPS as readonly string[]).includes(item));
  return [...new Set(valid)];
}

export interface HouseholdPreferences {
  textScale: TextScale;
  voiceEnabled: boolean;
  notifyWeather: boolean;
  notifyDiagnosis: boolean;
  notifyCapture: boolean;
  reminderEnabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export const DEFAULT_PREFERENCES: HouseholdPreferences = {
  textScale: 'normal',
  voiceEnabled: true,
  notifyWeather: true,
  notifyDiagnosis: true,
  notifyCapture: true,
  reminderEnabled: true,
  quietHoursStart: null,
  quietHoursEnd: null,
};

const QUIET_HOURS_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateQuietHours(
  start: string | null | undefined,
  end: string | null | undefined,
): { quietHoursStart: string | null; quietHoursEnd: string | null } {
  const quietHoursStart = start?.trim() ? start.trim() : null;
  const quietHoursEnd = end?.trim() ? end.trim() : null;
  if (!quietHoursStart && !quietHoursEnd) {
    return { quietHoursStart: null, quietHoursEnd: null };
  }
  if (!quietHoursStart || !quietHoursEnd) {
    throw badRequest(
      'INVALID_QUIET_HOURS',
      'Cần nhập đủ giờ bắt đầu và kết thúc yên lặng.',
    );
  }
  if (
    !QUIET_HOURS_PATTERN.test(quietHoursStart) ||
    !QUIET_HOURS_PATTERN.test(quietHoursEnd)
  ) {
    throw badRequest(
      'INVALID_QUIET_HOURS',
      'Giờ yên lặng cần theo định dạng HH:MM.',
    );
  }
  return { quietHoursStart, quietHoursEnd };
}

const LOCATION_CODE = /^[A-Za-z0-9_-]{2,10}$/;

export function validateLocation(
  provinceCode: string,
  communeCode: string,
): { provinceCode: string; communeCode: string } {
  const province = provinceCode.trim().toUpperCase();
  const commune = communeCode.trim().toUpperCase();
  if (!LOCATION_CODE.test(province) || !LOCATION_CODE.test(commune)) {
    throw badRequest('INVALID_LOCATION', 'Mã tỉnh/xã không hợp lệ.');
  }
  return { provinceCode: province, communeCode: commune };
}

export function assertDisplayName(value: string): string {
  const name = value.trim();
  if (name.length < 1 || name.length > 160) {
    throw badRequest(
      'INVALID_DISPLAY_NAME',
      'Tên hiển thị cần từ 1 đến 160 ký tự.',
    );
  }
  return name;
}

export const ACCESS_REPOSITORY = Symbol('ACCESS_REPOSITORY');

export interface AccountRecord extends Account {}
export interface HouseholdRecord extends Household {}
export interface ConsentRecord extends Consent {}
export interface AuthSessionRecord extends AuthSession {}

export interface CreateAccountHouseholdInput {
  loginIdentifier: string;
  passwordHash: string;
  displayName: string;
  provinceCode: string;
  communeCode: string;
  role?: AccountRole;
}

export interface AccessRepository {
  findAccountById(id: string): Promise<AccountRecord | null>;
  findAccountByIdentifier(identifier: string): Promise<AccountRecord | null>;
  createAccountWithHousehold(
    input: CreateAccountHouseholdInput,
  ): Promise<{ account: AccountRecord; household: HouseholdRecord }>;
  updateHouseholdProfile(
    householdId: string,
    displayName: string,
  ): Promise<HouseholdRecord>;
  updateHouseholdLocation(
    householdId: string,
    provinceCode: string,
    communeCode: string,
  ): Promise<HouseholdRecord>;
  updateHouseholdPreferences(
    householdId: string,
    preferences: HouseholdPreferences,
  ): Promise<HouseholdRecord>;
  updateHouseholdSafetyProfile(
    householdId: string,
    safetyProfile: Record<string, unknown> | null,
  ): Promise<HouseholdRecord>;
  updateHouseholdDetails(
    householdId: string,
    patch: HouseholdProfilePatch,
  ): Promise<HouseholdRecord>;
  findHouseholdByOwnerAccountId(
    accountId: string,
  ): Promise<HouseholdRecord | null>;
  findHouseholdById(householdId: string): Promise<HouseholdRecord | null>;
  listActiveLocations(): Promise<
    Array<{ provinceCode: string; communeCode: string }>
  >;
  findActiveHouseholdIdsForAlert(
    provinceCodes: string[],
    communeCodes: string[],
  ): Promise<string[]>;
  listConsents(householdId: string): Promise<ConsentRecord[]>;
  grantConsent(
    householdId: string,
    type: ConsentType,
    version: string,
  ): Promise<ConsentRecord>;
  revokeConsent(
    householdId: string,
    type: ConsentType,
  ): Promise<ConsentRecord | null>;
  createSession(input: {
    accountId: string;
    tokenHash: string;
    expiresAt: Date;
    deviceLabel?: string;
  }): Promise<AuthSessionRecord>;
  findSessionByTokenHash(tokenHash: string): Promise<AuthSessionRecord | null>;
  revokeSession(sessionId: string): Promise<void>;
  rotateSession(
    sessionId: string,
    expectedTokenHash: string,
    newTokenHash: string,
    expiresAt: Date,
  ): Promise<boolean>;
}

export function requireHousehold(
  household: HouseholdRecord | null,
): HouseholdRecord {
  if (!household) {
    throw notFound('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ gia đình.');
  }
  return household;
}
