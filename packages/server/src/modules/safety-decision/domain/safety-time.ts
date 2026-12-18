import { badRequest } from '../../../shared/errors/domain-error.js';

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;

export interface ParsedAppliedAt {
  appliedAt: Date;
  timePrecision: 'EXACT' | 'DAY';
  dateOnly: boolean;
}

/**
 * Parse an applied-at input conservatively:
 * - date only (YYYY-MM-DD) => 23:59 Asia/Ho_Chi_Minh on that date;
 * - local datetime without offset => interpreted in Asia/Ho_Chi_Minh;
 * - ISO with offset/Z => used verbatim.
 * Multiple doses => the latest timestamp (last dose) wins.
 */
export function parseAppliedAt(input: {
  appliedAt?: string | null;
  doses?: string[] | null;
}): ParsedAppliedAt | null {
  const values: string[] = [];
  if (Array.isArray(input.doses)) {
    for (const dose of input.doses) {
      if (typeof dose === 'string' && dose.trim()) values.push(dose.trim());
    }
  }
  if (typeof input.appliedAt === 'string' && input.appliedAt.trim()) {
    values.push(input.appliedAt.trim());
  }
  if (values.length === 0) return null;

  let latest: ParsedAppliedAt | null = null;
  for (const raw of values) {
    const parsed = parseSingleAppliedAt(raw);
    if (!latest || parsed.appliedAt.getTime() > latest.appliedAt.getTime()) {
      latest = parsed;
    }
  }
  return latest;
}

export function parseSingleAppliedAt(raw: string): ParsedAppliedAt {
  const dateOnly = DATE_ONLY_PATTERN.exec(raw);
  if (dateOnly) {
    const value = new Date(`${raw}T23:59:00+07:00`);
    if (Number.isNaN(value.getTime())) {
      throw badRequest('INVALID_APPLIED_AT', 'Thời điểm sử dụng không hợp lệ.');
    }
    validateCalendarDate(raw, value);
    return { appliedAt: value, timePrecision: 'DAY', dateOnly: true };
  }
  const normalized = LOCAL_DATETIME_PATTERN.test(raw) ? `${raw}+07:00` : raw;
  const value = new Date(normalized);
  if (Number.isNaN(value.getTime())) {
    throw badRequest('INVALID_APPLIED_AT', 'Thời điểm sử dụng không hợp lệ.');
  }
  return { appliedAt: value, timePrecision: 'EXACT', dateOnly: false };
}

export function computeSafeFrom(appliedAt: Date, withholdDays: number): Date {
  return new Date(appliedAt.getTime() + withholdDays * DAY_MS);
}

export function remainingDays(now: Date, safeFrom: Date): number {
  const diff = safeFrom.getTime() - now.getTime();
  if (diff <= 0) return 0;
  return Math.ceil(diff / DAY_MS);
}

export function toVnDateString(date: Date): string {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vn.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatVnDateTime(date: Date): string {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vn.getUTCDate()).padStart(2, '0');
  const hour = String(vn.getUTCHours()).padStart(2, '0');
  const minute = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

function validateCalendarDate(raw: string, parsed: Date): void {
  if (toVnDateString(parsed) !== raw) {
    throw badRequest('INVALID_APPLIED_AT', 'Ngày sử dụng không hợp lệ.');
  }
}
