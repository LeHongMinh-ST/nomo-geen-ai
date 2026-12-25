import {
  addDaysToDateString,
  isValidDateString,
} from '../time/vietnam-time.js';
import { parseHarvestAmount } from './harvest-text.js';
import { parseAreaFromText } from './slot-extraction.js';
import {
  hasQuestionCue,
  normalizeText,
  parseVietnameseNumber,
  VI_NUMBER_TOKEN_SOURCE,
} from './text.util.js';

/**
 * Deterministic reading of commands that change data already recorded. They
 * share words with logging ("dời lịch tưới" contains "tưới"), so relying on the
 * model alone can record an action that never happened.
 */
export type EditIntent = 'reschedule_care_task' | 'update_production_unit';

export function isEditIntent(value: unknown): value is EditIntent {
  return value === 'reschedule_care_task' || value === 'update_production_unit';
}

const TASK_WORDS: Array<[RegExp, string]> = [
  [/\btuoi\b/, 'watering'],
  [/\b(?:bon|phan bon)\b/, 'fertilize'],
  [/\b(?:phun|xit)\b/, 'spray'],
  [/\b(?:lam|nho) co\b/, 'weeding'],
  [/\btia\b/, 'pruning'],
  [/\bbat sau\b/, 'manual_pest_removal'],
  [/\bkiem tra\b/, 'check'],
  [/\bthu hoach\b/, 'harvest'],
  [/\bcho\b[^,.;]{0,20}\ban\b/, 'feeding'],
  [/\bcan\s+(?:mau|dan|ga|vit|lon|heo|ca|tom)\b/, 'weighing'],
  [/\b(?:do|kiem tra|thu)\s+(?:chat luong\s+)?nuoc\b/, 'water_quality_check'],
  [/\b(?:tiem|vac xin)\b/, 'vaccination'],
];

export function careTaskTypesFromText(text: string): string[] {
  const normalized = normalizeText(text);
  return TASK_WORDS.filter(([pattern]) => pattern.test(normalized)).map(
    ([, type]) => type,
  );
}

const RESCHEDULE_PATTERN =
  /\b(?:doi|hoan|lui|chuyen)\s+(?:lai\s+)?(?:lich|viec|cong viec|ngay|buoi|gio|tuoi|bon|phun|xit|lam co|nho co|tia|bat sau|kiem tra|thu hoach|cho an|tiem)\b/;
const NEGATED_RESCHEDULE_PATTERN =
  /\b(?:khong|dung|chua|chang|da|vua)\s+(?:(?:can|phai|muon|nen)\s+)?(?:doi|hoan|lui|chuyen)\b/;
/** "…được không?" on a command is politeness, not a knowledge question. */
const POLITE_TAIL = /\s*,?\s*(?:duoc|dc)\s+(?:khong|ko|chu)\s*[?.!]*$/;

function isRescheduleClause(clause: string): boolean {
  return (
    RESCHEDULE_PATTERN.test(clause) &&
    !NEGATED_RESCHEDULE_PATTERN.test(clause) &&
    !hasQuestionCue(clause.replace(POLITE_TAIL, ''))
  );
}

const UNIT_EDIT_VERB = /\b(?:sua|cap nhat|dieu chinh|thay doi|doi|chinh)\b/;
const NEGATED_EDIT_VERB =
  /\b(?:khong|dung|chua)\s+(?:(?:can|phai|muon|nen)\s+)?(?:sua|cap nhat|dieu chinh|thay doi|doi|chinh)\b/;
const SITE_NOUN = /\b(?:luong|chau|gian|nha mang|ruong|chuong|ao|be|khay)\b/;
const COUNT_ATTRIBUTE = /\bso\s+(?:luong\s+)?(?:cay|goc|khom|bui|con|dan)\b/;
const HARVESTED_PATTERN = /\bthu hoach\s+(?:xong|het)\b/;
const NOT_HARVESTED_PATTERN =
  /\b(?:chua|khong|khi|neu|sau|sap|se|truoc)\b[^,.;]*\bthu hoach\b|\bthu hoach\s+(?:xong|het)\s+(?:chua|thi)\b/;

function isHarvestedClause(clause: string): boolean {
  return (
    HARVESTED_PATTERN.test(clause) &&
    // With an amount it is a harvest to record, not just a status.
    parseHarvestAmount(clause) === null &&
    !NOT_HARVESTED_PATTERN.test(clause) &&
    !hasQuestionCue(clause)
  );
}

const COMMAND_WORDS = new RegExp(
  `\\b(?:${VI_NUMBER_TOKEN_SOURCE}|toi|minh|em|anh|chi|ban|oi|muon|can|hay|giup|ho|cho|xin|vui long|lam on|a|nhe|nha|nhe|voi|di|duoc|khong|dc|ko|so voi|doi|hoan|lui|chuyen|sua|cap nhat|dieu chinh|thay|chinh|lai|lich|cong|viec|cham soc|nhac|ngay|buoi|gio|luc|phut|ruoi|hom|bua|sang|trua|chieu|dem|nay|qua|mai|kia|mot|mong|mung|tuan|thang|nam|thu|tu|bay|chu nhat|cuoi|sau|toi|nua|den|vao|vi|la|tu|thanh|len|xuong|som|muon hon|hon|tre|them|tiep theo|gan nhat|dau|lan|dot|tuoi|nuoc|bon|phan|phun|xit|thuoc|lam|nho|co|tia|canh|la|bat|kiem tra|sau benh|benh|thu hoach|xong|het|da|an|tiem|vac xin|dien tich|so|luong|cua|cay|goc|khom|bui|con|dan|va|m2|met|vuong|m|ha|hecta|sao|mau|luong|chau|gian|vuon|ao|chuong|ruong)\\b`,
  'g',
);

/**
 * True when the command carries words that are neither part of the command nor a
 * known unit ("dời lịch tưới sầu riêng"), so no unit may be assumed for it.
 */
export function namesSomethingElse(command: string): boolean {
  const rest = normalizeText(command)
    .replace(/\d+/g, ' ')
    .replace(COMMAND_WORDS, ' ')
    .replace(/[^a-z]+/g, ' ')
    .trim();
  return rest.length > 0;
}

/** True when an area edit names a planting, not the farm or nothing at all. */
function namesPlanting(clause: string): boolean {
  if (SITE_NOUN.test(clause)) return true;
  if (/\b(?:vuon|trang trai|ho so)\b/.test(clause)) return false;
  const rest = clause
    .replace(new RegExp(`\\b${VI_NUMBER_TOKEN_SOURCE}\\b`, 'g'), ' ')
    .replace(
      /\b(?:toi|minh|em|muon|can|hay|giup|ho|sua|cap nhat|dieu chinh|thay doi|doi|chinh|lai|dien tich|cua|cho|tu|thanh|sang|len|xuong|la|con|m2|met|vuong|m|ha|hecta|sao|cong|mau|nhe|nha|a)\b/g,
      ' ',
    )
    .replace(/[^a-z]+/g, ' ')
    .trim();
  return rest.length > 0;
}

function isUnitUpdateClause(clause: string): boolean {
  if (isHarvestedClause(clause)) return true;
  if (
    !UNIT_EDIT_VERB.test(clause) ||
    NEGATED_EDIT_VERB.test(clause) ||
    hasQuestionCue(clause.replace(POLITE_TAIL, ''))
  ) {
    return false;
  }
  if (COUNT_ATTRIBUTE.test(clause)) return true;
  if (/\b(?:so luong|bao nhieu)\b/.test(clause) && namesPlanting(clause)) {
    return true;
  }
  return /\bdien tich\b/.test(clause) && namesPlanting(clause);
}

function editIntentOf(clause: string): EditIntent | null {
  if (isRescheduleClause(clause)) return 'reschedule_care_task';
  if (isUnitUpdateClause(clause)) return 'update_production_unit';
  return null;
}

/** Sentences, plus "…, hôm nay đã bón phân" tails that report another action. */
function clausesOf(text: string): string[] {
  return normalizeText(text.replace(/\n+/g, '. '))
    .split(/[;!]+|(?<=\?)|\.(?!\d)/)
    .flatMap((sentence) =>
      sentence.split(
        /(?:,|\bva\b|\bnhung\b)\s+(?=(?:(?:hom nay|hom qua|sang nay|chieu nay|toi|minh|em|con)\s+)*(?:da|vua)\b)/,
      ),
    )
    .map((clause) => clause.trim())
    .filter(Boolean);
}

/** Only the words of the edit itself; replies without a command stay whole. */
export function editScope(text: string, intent: EditIntent): string {
  const own = clausesOf(text).filter(
    (clause) => editIntentOf(clause) === intent,
  );
  return own.length > 0 ? own.join('. ') : normalizeText(text);
}

export function detectEditIntent(text: string): EditIntent | null {
  for (const clause of clausesOf(text)) {
    const intent = editIntentOf(clause);
    if (intent) return intent;
  }
  return null;
}

/** Any talk of moving a task, including "đừng dời…" and "đã dời… rồi". */
export function mentionsReschedule(text: string): boolean {
  return RESCHEDULE_PATTERN.test(normalizeText(text));
}

/**
 * True when `quote` comes from a part of `text` that is not an edit command,
 * e.g. the second half of "Dời lịch tưới sang mai, hôm nay đã bón phân".
 */
export function isOutsideEditCommand(
  text: string,
  quote: string | undefined,
): boolean {
  const needle = normalizeText(quote ?? '')
    .replace(/[.!?]+$/, '')
    .trim();
  if (!needle) return false;
  return clausesOf(text).some(
    (clause) =>
      editIntentOf(clause) === null &&
      !RESCHEDULE_PATTERN.test(clause) &&
      clause.includes(needle),
  );
}

interface FoundDate {
  index: number;
  end: number;
  value: string;
  /** Preceded by "thay vì": the date being replaced. */
  replaced: boolean;
}

const WEEKDAYS: Record<string, number> = {
  hai: 1,
  '2': 1,
  ba: 2,
  '3': 2,
  tu: 3,
  '4': 3,
  nam: 4,
  '5': 4,
  sau: 5,
  '6': 5,
  bay: 6,
  '7': 6,
};

function weekdayOf(date: string): number {
  // 1 = Monday … 7 = Sunday.
  return new Date(`${date}T00:00:00.000Z`).getUTCDay() || 7;
}

function dateFromParts(
  today: string,
  day: number,
  month: number,
  rawYear?: string,
): string | null {
  const build = (year: number) => {
    const value = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isValidDateString(value) ? value : null;
  };
  if (rawYear) {
    return build(Number(rawYear.length === 2 ? `20${rawYear}` : rawYear));
  }
  const year = Number(today.slice(0, 4));
  const value = build(year);
  return value && value < today ? build(year + 1) : value;
}

function dayOfMonth(today: string, day: number): string | null {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const inMonth = `${today.slice(0, 7)}-${String(day).padStart(2, '0')}`;
  if (isValidDateString(inMonth) && inMonth >= today) return inMonth;
  return dateFromParts(
    today,
    day,
    month === 12 ? 1 : month + 1,
    String(month === 12 ? year + 1 : year),
  );
}

const DAY_WORDS =
  '(?:(?:hai |ba )?muoi(?: (?:mot|hai|ba|bon|tu|lam|nam|sau|bay|tam|chin))?|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin)';
const MONTH_WORDS =
  '(?:muoi (?:mot|hai)|muoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin)';
const SPOKEN_DATE = new RegExp(
  `\\b(ngay|mong|mung) (${DAY_WORDS}|\\d{1,2}) thang (${MONTH_WORDS}|\\d{1,2})\\b`,
  'g',
);

/** "mung mot thang mot" → "ngay 1 thang 1"; input is already normalized. */
export function digitsInSpokenDates(normalized: string): string {
  return normalized.replace(
    SPOKEN_DATE,
    (_, _prefix, day: string, month: string) =>
      `ngay ${parseVietnameseNumber(day)} thang ${parseVietnameseNumber(month)}`,
  );
}

function findDates(source: string, today: string): FoundDate[] {
  const normalized = digitsInSpokenDates(source);
  const number = VI_NUMBER_TOKEN_SOURCE;
  const addDays = (days: number | null) =>
    days !== null && Number.isInteger(days)
      ? addDaysToDateString(today, days)
      : null;
  const matchers: Array<[RegExp, (match: RegExpMatchArray) => string | null]> =
    [
      [
        /\b\d{4}-\d{2}-\d{2}\b/g,
        (match) => (isValidDateString(match[0]) ? match[0] : null),
      ],
      [
        /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?(?!\d)/g,
        (match) =>
          dateFromParts(today, Number(match[1]), Number(match[2]), match[3]),
      ],
      [
        /\b(?:ngay\s+)?(?:mong\s+|mung\s+)?(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+nam\s+(\d{4}))?\b/g,
        (match) =>
          dateFromParts(today, Number(match[1]), Number(match[2]), match[3]),
      ],
      [
        new RegExp(`\\bsau\\s+(${number})\\s+(ngay|tuan)\\b`, 'g'),
        (match) => addDays(daysOf(match[1], match[2])),
      ],
      [
        new RegExp(`\\b(${number})\\s+(ngay|tuan)\\s+(?:nua|toi)\\b`, 'g'),
        (match) => addDays(daysOf(match[1], match[2])),
      ],
      [
        /(?<!\b(?:lan|cai|viec|muc|luong|chuong|so)\s)\bthu\s+(hai|ba|tu|nam|sau|bay|[2-7])\b(?:\s+(tuan\s+(?:sau|toi)))?/g,
        (match) =>
          nextWeekday(today, WEEKDAYS[match[1] ?? ''] ?? 0, Boolean(match[2])),
      ],
      [
        /\bchu nhat\b(?:\s+(tuan\s+(?:sau|toi)))?/g,
        (match) => nextWeekday(today, 7, Boolean(match[1])),
      ],
      [
        /\bcuoi tuan\b(?:\s+(sau|toi))?/g,
        (match) => nextWeekday(today, 6, Boolean(match[1])),
      ],
      [/\btuan\s+(?:sau|toi)\b/g, () => addDays(7)],
      [/\b(?:ngay|hom|bua|sang|trua|chieu|toi)\s+mot\b/g, () => addDays(2)],
      [/\bngay\s+kia\b/g, () => addDays(2)],
      [/\b(?:hom|bua|sang|trua|chieu|toi|qua|vao)\s+kia\b/g, () => addDays(-2)],
      [
        /\b(?:ngay|hom|bua|sang|trua|chieu|toi|den|qua|vao)\s+mai\b|^mai\b|\bmai$/g,
        () => addDays(1),
      ],
      [/\b(?:hom|bua|sang|trua|chieu|toi)\s+nay\b/g, () => today],
      [
        /\bngay\s+(?:mong\s+|mung\s+)?(\d{1,2})\b(?!\s*(?:ngay|gio|tuan|thang|m2|cay|con))/g,
        (match) => dayOfMonth(today, Number(match[1])),
      ],
    ];
  const found: FoundDate[] = [];
  for (const [pattern, resolve] of matchers) {
    for (const match of normalized.matchAll(pattern)) {
      const index = match.index ?? 0;
      const end = index + match[0].length;
      if (found.some((item) => index < item.end && end > item.index)) continue;
      const value = resolve(match);
      if (!value) continue;
      const replaced = /\b(?:thay vi|thay cho|khong phai)\s+(?:la\s+)?$/.test(
        normalized.slice(0, index),
      );
      found.push({ index, end, value, replaced });
    }
  }
  return found.sort((left, right) => left.index - right.index);
}

function daysOf(raw?: string, unit?: string): number | null {
  const value = parseVietnameseNumber(raw ?? '');
  return value === null ? null : value * (unit === 'tuan' ? 7 : 1);
}

function nextWeekday(today: string, weekday: number, nextWeek: boolean) {
  if (!weekday) return null;
  const delta = weekday - weekdayOf(today);
  if (nextWeek) return addDaysToDateString(today, delta + 7);
  return addDaysToDateString(today, delta > 0 ? delta : delta + 7);
}

/** Single date the user names, or null. Past dates are returned as spoken. */
export function parseVietnameseDate(
  text: string,
  today: string,
): string | null {
  const dates = findDates(normalizeText(text), today).filter(
    (item) => !item.replaced,
  );
  return dates[dates.length - 1]?.value ?? null;
}

export function parseVietnameseTime(text: string): string | null {
  const matches = [
    ...normalizeText(text).matchAll(
      /\b(\d{1,2})\s*(?:gio|h|:)\s*(?:(\d{2})\b|(ruoi)\b)?\s*(sang|trua|chieu|toi|dem)?/g,
    ),
  ];
  const match = matches[matches.length - 1];
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : match[3] ? 30 : 0;
  const period = match[4];
  if ((period === 'chieu' || period === 'toi') && hour < 12) hour += 12;
  if (period === 'trua' && hour <= 3) hour += 12;
  if (period === 'dem' && hour >= 6 && hour < 12) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export interface RescheduleRequest {
  /** New calendar date. */
  dueDate?: string;
  /** Move relative to the task's own date ("lùi 2 ngày"). */
  shiftDays?: number;
  dueTime?: string;
  /** Current date of the task when the user states it. */
  fromDate?: string;
}

export function parseRescheduleRequest(
  text: string,
  today: string,
): RescheduleRequest {
  const normalized = editScope(text, 'reschedule_care_task');
  const dates = findDates(normalized, today);
  const targets = dates.filter((item) => !item.replaced);
  const target = targets[targets.length - 1];
  const from = dates.find((item) => item.value !== target?.value);
  const dueTime = parseVietnameseTime(normalized);
  const request: RescheduleRequest = {
    ...(target ? { dueDate: target.value } : {}),
    ...(from ? { fromDate: from.value } : {}),
    ...(dueTime ? { dueTime } : {}),
  };
  if (target) return request;
  const shift = new RegExp(
    `\\b(${VI_NUMBER_TOKEN_SOURCE})\\s+(ngay|tuan)\\b`,
  ).exec(normalized);
  const days = shift ? daysOf(shift[1], shift[2]) : null;
  if (days !== null && Number.isInteger(days) && days > 0) {
    request.shiftDays = /\bsom\b/.test(normalized) ? -days : days;
  }
  return request;
}

export interface UnitUpdateRequest {
  areaM2?: number;
  /** Plants or animals; the unit's domain decides which column it fills. */
  count?: number;
  status?: 'HARVESTED';
}

/** In "từ 20 thành 45" the new value is what follows the last connector. */
function newValuePart<T>(
  text: string,
  parse: (part: string) => T | null,
): T | null {
  const connectors = [...text.matchAll(/\b(?:thanh|sang|len|xuong|la)\b/g)];
  for (const match of connectors.reverse()) {
    const value = parse(text.slice((match.index ?? 0) + match[0].length));
    if (value !== null) return value;
  }
  return parse(text);
}

function parseCount(part: string): number | null {
  const normalized = normalizeText(part);
  if (parseAreaFromText(part)) return null;
  const match =
    new RegExp(
      `\\b(${VI_NUMBER_TOKEN_SOURCE})\\s*(?:cay|goc|khom|bui|con|dan)\\b`,
    ).exec(normalized) ??
    new RegExp(`^\\s*(${VI_NUMBER_TOKEN_SOURCE})\\b`).exec(normalized);
  const value = match?.[1] ? parseVietnameseNumber(match[1]) : null;
  return value !== null && Number.isInteger(value) && value > 0 ? value : null;
}

export function parseUnitUpdateRequest(
  text: string,
  regionHint = '',
): UnitUpdateRequest {
  const scope = editScope(text, 'update_production_unit');
  const area = newValuePart(scope, (part) =>
    parseAreaFromText(part, regionHint),
  );
  const count = newValuePart(scope, parseCount);
  return {
    ...(area ? { areaM2: area.value } : {}),
    ...(count !== null ? { count } : {}),
    ...(clausesOf(scope).some(isHarvestedClause)
      ? { status: 'HARVESTED' as const }
      : {}),
  };
}
