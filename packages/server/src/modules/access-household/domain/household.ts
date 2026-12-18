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
