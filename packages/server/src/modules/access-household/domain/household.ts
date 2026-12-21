import type {
  Account,
  AccountRole,
  AuthSession,
  Consent,
  ConsentType,
  Household,
} from '@prisma/client';
import { badRequest } from '../../../shared/errors/domain-error.js';
import {
  HOUSEHOLD_PROFILE_FIELDS,
  HOUSEHOLD_PROFILE_META_KEYS,
  type HouseholdGoal,
  parseHouseholdGoalList,
  parseSensitiveGroupList,
  type SensitiveGroup,
} from '../../../shared/household-profile.js';

export const TEXT_SCALES = ['normal', 'large'] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

export interface HouseholdProfilePatch {
  displayName?: string;
  provinceCode?: string;
  communeCode?: string;
  goals?: HouseholdGoal[];
  sensitiveGroups?: SensitiveGroup[];
}

function normalizeHouseholdGoals(raw: unknown): HouseholdGoal[] {
  const result = parseHouseholdGoalList(raw);
  if (!result.ok) {
    const { error } = result;
    if (error.reason === 'too_many') {
      throw badRequest(
        'TOO_MANY_HOUSEHOLD_GOALS',
        'Mục tiêu hộ vượt quá giới hạn.',
      );
    }
    throw badRequest('INVALID_HOUSEHOLD_GOAL', 'Mục tiêu hộ không hợp lệ.', {
      ...(error.value !== undefined ? { value: error.value } : {}),
      ...(error.allowed ? { allowed: error.allowed } : {}),
    });
  }
  return result.values;
}

function normalizeSensitiveGroups(raw: unknown): SensitiveGroup[] {
  const result = parseSensitiveGroupList(raw);
  if (!result.ok) {
    const { error } = result;
    throw badRequest(
      'INVALID_SENSITIVE_GROUP',
      'Nhóm người cần chú ý không hợp lệ.',
      {
        ...(error.value !== undefined ? { value: error.value } : {}),
        ...(error.allowed ? { allowed: error.allowed } : {}),
      },
    );
  }
  return result.values;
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

export interface HouseholdSafetyProfileUpdate {
  safetyProfile: Record<string, unknown> | null;
  sensitiveGroups?: SensitiveGroup[];
}

/**
 * Legacy `PATCH /households/me/safety-profile` payload. When `groups` is
 * present it is validated with the same canonical rules as capture and synced
 * to the Household.sensitiveGroups source-of-truth column.
 */
export function normalizeHouseholdSafetyProfile(
  input: Record<string, unknown> | null,
): HouseholdSafetyProfileUpdate {
  if (input === null) {
    return { safetyProfile: null, sensitiveGroups: [] };
  }
  if (!Object.hasOwn(input, 'groups')) {
    return { safetyProfile: input };
  }
  const sensitiveGroups = normalizeSensitiveGroups(input.groups);
  return {
    safetyProfile: { ...input, groups: sensitiveGroups },
    sensitiveGroups,
  };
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

function validateQuietHours(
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

export function normalizeHouseholdPreferences(
  current: HouseholdPreferences,
  patch: Partial<HouseholdPreferences>,
): HouseholdPreferences {
  const next: HouseholdPreferences = { ...current };
  for (const key of Object.keys(patch) as Array<keyof HouseholdPreferences>) {
    const value = patch[key];
    if (value !== undefined) {
      (next as unknown as Record<string, unknown>)[key] = value;
    }
  }
  if (!TEXT_SCALES.includes(next.textScale)) {
    throw badRequest(
      'INVALID_TEXT_SCALE',
      'Mức chữ chỉ hỗ trợ normal hoặc large.',
    );
  }
  const quietHours = validateQuietHours(
    next.quietHoursStart,
    next.quietHoursEnd,
  );
  next.quietHoursStart = quietHours.quietHoursStart;
  next.quietHoursEnd = quietHours.quietHoursEnd;
  return next;
}

function assertDisplayName(value: string): string {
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
    update: HouseholdSafetyProfileUpdate,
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
