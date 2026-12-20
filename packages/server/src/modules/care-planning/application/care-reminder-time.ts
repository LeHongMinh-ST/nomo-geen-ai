import { isValidTimeString } from '../../../shared/time/vietnam-time.js';

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

export function toVietnamTimeString(value: Date): string {
  return new Date(value.getTime() + VIETNAM_OFFSET_MS)
    .toISOString()
    .slice(11, 16);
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
