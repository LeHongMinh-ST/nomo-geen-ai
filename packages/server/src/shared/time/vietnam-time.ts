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

/**
 * The year of a day named without one, for work reported as done. "30/12" said
 * on 25/12 is next week, said on 5/1 it is last week; anything further ahead
 * than a month is taken as the last time that day passed.
 */
export function yearlessDate(
  today: string,
  day: number,
  month: number,
): string | null {
  const year = Number(today.slice(0, 4));
  const dates = [year - 1, year, year + 1]
    .map(
      (value) =>
        `${value}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    )
    .filter(isValidDateString);
  const limit = addDaysToDateString(today, 31);
  return (
    dates.find((date) => date > today && date <= limit) ??
    dates.filter((date) => date <= today).at(-1) ??
    null
  );
}

export const TIME_STRING_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && TIME_STRING_PATTERN.test(value);
}
