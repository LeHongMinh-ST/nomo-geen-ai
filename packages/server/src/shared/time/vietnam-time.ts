export const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

export function toVietnamDateString(value: Date = new Date()): string {
  return new Date(value.getTime() + VIETNAM_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

export function addDaysToDateString(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function daysBetweenDateStrings(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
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
/** Formats a YYYY-MM-DD business date for Vietnamese display: 22/12/2026. */
export function displayDate(value: string): string {
  return value.split('-').reverse().join('/');
}

export function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && TIME_STRING_PATTERN.test(value);
}
