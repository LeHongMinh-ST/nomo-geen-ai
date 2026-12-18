export const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

export function toVietnamDateString(value: Date = new Date()): string {
  return new Date(value.getTime() + VIETNAM_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

export function toVietnamTimeString(value: Date = new Date()): string {
  return new Date(value.getTime() + VIETNAM_OFFSET_MS)
    .toISOString()
    .slice(11, 16);
}

export function addDaysToDateString(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** Prisma `@db.Date` values are stored as UTC midnight of the business date. */
export function dateStringToUtcDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function utcDateToDateString(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = dateStringToUtcDate(value);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export const TIME_STRING_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && TIME_STRING_PATTERN.test(value);
}

/** UTC window covering the Vietnam business day `date`. */
export function vietnamDayRangeUtc(date: string): { start: Date; end: Date } {
  const start = new Date(`${date}T00:00:00.000+07:00`);
  return {
    start,
    end: new Date(start.getTime() + 24 * 60 * 60 * 1000),
  };
}

export function isWithinQuietHours(
  now: Date,
  start: string | null | undefined,
  end: string | null | undefined,
): boolean {
  if (!start || !end || !isValidTimeString(start) || !isValidTimeString(end)) {
    return false;
  }
  if (start === end) return false;
  const current = toVietnamTimeString(now);
  if (start < end) return current >= start && current < end;
  return current >= start || current < end;
}

export type VietnamSeason = 'mua_mua' | 'mua_kho';

/** Simple deterministic Vietnamese tropical season split for template scoping. */
export function vietnamSeason(month: number): VietnamSeason {
  return month >= 4 && month <= 10 ? 'mua_mua' : 'mua_kho';
}
