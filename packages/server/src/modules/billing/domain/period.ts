import { addDaysToDateString } from '../../../shared/time/vietnam-time.js';

function parseDateParts(date: string): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number);
  return [year ?? 0, month ?? 1, day ?? 1];
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Add calendar months from the original start date, clamping month-end. */
export function addMonths(startsOn: string, months: number): string {
  const [year, month, day] = parseDateParts(startsOn);
  const total = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

export interface BillingPeriod {
  start: string;
  nextStart: string;
  /** Zero-based month index since `startsOn`. */
  index: number;
}

/** Current billing month for a paid subscription that started on `startsOn`. */
export function currentPeriod(startsOn: string, today: string): BillingPeriod {
  const [startYear, startMonth] = parseDateParts(startsOn);
  const [todayYear, todayMonth] = parseDateParts(today);
  let index = (todayYear - startYear) * 12 + (todayMonth - startMonth);
  if (index < 0) index = 0;
  while (index > 0 && addMonths(startsOn, index) > today) index -= 1;
  while (addMonths(startsOn, index + 1) <= today) index += 1;
  return {
    start: addMonths(startsOn, index),
    nextStart: addMonths(startsOn, index + 1),
    index,
  };
}

export function expiresOnOf(
  startsOn: string,
  months: number,
  carriedMonths = 0,
): string {
  return addDaysToDateString(addMonths(startsOn, months + carriedMonths), -1);
}
