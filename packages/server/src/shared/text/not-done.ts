import { toVietnamDateString, yearlessDate } from '../time/vietnam-time.js';
import { digitsInSpokenDates, parseVietnameseDate } from './edit-command.js';
import { hasQuestionCue, normalizeText } from './text.util.js';

/**
 * Verbs that report care/input/harvest work. Kept in one place so a negated
 * action is recognised the same way in every clause.
 */
/**
 * Other ways to say the same recorded action, so a flock or a pond is checked
 * like a garden bed. "…" stands for up to three words: "cho … ăn" is also
 * "cho gà ăn".
 */
const SAME_ACTION: Record<string, readonly string[]> = {
  'thu hoạch': [
    'hái',
    'gặt',
    'xuất chuồng',
    'xuất bán',
    'bán đàn',
    'bán lứa',
    'nhặt … trứng',
    'lấy trứng',
    'vắt sữa',
    'kéo lưới',
    'đánh bắt',
  ],
  phun: ['xịt', 'cho … uống', 'trộn thuốc'],
  tiêm: ['chích'],
  'cho ăn': ['cho … ăn'],
  'đo nước': ['thử nước', 'thay nước'],
  'kiểm tra': ['quan sát', 'theo dõi', 'dọn chuồng'],
};

const ACTION_VERBS = [
  'tưới',
  'bón',
  'phun',
  'xịt',
  'làm cỏ',
  'nhổ cỏ',
  'dọn cỏ',
  'cắt cỏ',
  'tỉa',
  'bắt sâu',
  'ngắt sâu',
  'kiểm tra',
  'quan sát',
  'theo dõi',
  'cho ăn',
  'cân',
  'đo nước',
  'thử nước',
  'tiêm',
  'tiêm phòng',
  'tiêm vắc xin',
  'thu hoạch',
  'hái',
  'gặt',
  'cắt',
  'trồng',
  'gieo',
  'cấy',
  ...Object.values(SAME_ACTION).flat(),
];

const NEGATION = ['không', 'chưa', 'chẳng', 'đừng', 'ko', 'k'];
const INTENTION = ['định', 'sẽ', 'sắp', 'chuẩn bị'];
const FUTURE_RELATIVE =
  /\b(?:mai|mốt|tuần sau|tuần tới|tháng sau|tháng tới|ngày kia|ngày mốt)\b/iu;
/** "Mai tôi mới phun"; not "cây mai mới trồng", "hai mươi mốt mới trồng". */
const NOT_BEFORE = new RegExp(
  `(?<!(?:cây|mươi|bông|hoa|chậu|gốc)\\s+)${FUTURE_RELATIVE.source}.*\\smới\\s+(?<rest>.*)`,
  'iu',
);
const COMPLETED = /\b(?:đã|rồi|vừa|mới)\b/iu;
const ABSOLUTE_DATE =
  /\b(?:ngày|mùng|mong)\s+\d{1,2}(?:\s+tháng\s+\d{1,2})?\b|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b|\b\d{4}-\d{2}-\d{2}\b/iu;

/** Applied to normalized text; the cue keeps "bón 1/2 bao" from being a day. */
const NAMED_DAY =
  /\b(?:ngay|hom|mung|mong|vao)\s+(\d{1,2})(?:\s*[/-]\s*|\s+thang\s+)(\d{1,2})(?:(?:\s*[/-]\s*|\s+nam\s+)(\d{4}))?\b/;

/** "Phun ngày 30/12" said on 25/12: that day has not come yet. */
export function namesFutureDay(clause: string): boolean {
  const match = NAMED_DAY.exec(digitsInSpokenDates(normalizeText(clause)));
  if (!match?.[1] || !match[2]) return false;
  const today = toVietnamDateString();
  const day = match[3]
    ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`
    : yearlessDate(today, Number(match[1]), Number(match[2]));
  return day !== null && day > today;
}

/** "Ngày 30/12, tôi phun thuốc": the day belongs to the work after the comma. */
const LEADING_DAY =
  /((?:^|[.!?;\n])\s*(?:vào\s+)?(?:ngày|mùng|mồng)\s+[\p{L}\p{N}\s/-]{1,40}?)\s*,/giu;

/** Split a sentence into clauses, keeping the words that negate each action. */
function splitActionClauses(text: string): string[] {
  return text
    .normalize('NFC')
    .replace(LEADING_DAY, (match, lead: string) =>
      hasAction(lead) ? match : `${lead} `,
    )
    .split(/[.!?;,\n]+|\b(?:nhưng|chứ|mà|song)\b/iu)
    .map((clause) => clause.trim())
    .filter(Boolean);
}

function verbPattern(verb: string): RegExp {
  const escaped = verb
    .split(/\s+/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+')
    .replace('\\s+…', '(?:\\s+\\p{L}+){0,3}');
  return new RegExp(`(?<!\\p{L})${escaped}(?!\\p{L})`, 'iu');
}

function verbsFor(action?: string): readonly string[] {
  return action ? [action, ...(SAME_ACTION[action] ?? [])] : ACTION_VERBS;
}

export function hasAction(clause: string, action?: string): boolean {
  return verbsFor(action).some((verb) => verbPattern(verb).test(clause));
}

function prefixBefore(clause: string, action?: string): string {
  let earliest = clause.length;
  for (const verb of verbsFor(action)) {
    const match = verbPattern(verb).exec(clause);
    if (match && match.index < earliest) earliest = match.index;
  }
  return clause.slice(0, earliest);
}

function hasWord(words: readonly string[], text: string): boolean {
  return words.some((word) =>
    new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'iu').test(text),
  );
}

/**
 * True when the clause says the action has not happened: negated ("không
 * tưới", "chưa phun"), intended ("định bón", "sẽ phun"), or placed after today
 * ("mai bón"). Only the same clause counts so "chỉ làm cỏ chứ không tưới"
 * still records weeding and "tưới rồi, mai bón" still records watering.
 *
 * Vietnamese diacritics are kept: "đừng", "đúng" and "dùng" differ.
 */
function saidNotDone(clause: string, action?: string): boolean {
  const value = clause.normalize('NFC').trim();
  if (!value) return false;
  if (/(?:^|\s)chưa\s*[?.!]*$/iu.test(value)) return false;
  if (hasQuestionCue(value)) return false;
  if (!hasAction(value, action)) return false;
  const prefix = prefixBefore(value, action) || value;
  if (hasWord(NEGATION, prefix)) return true;
  if (hasWord(INTENTION, prefix)) return true;
  if (namesFutureDay(value)) return true;
  // "Mai tôi mới phun": here "mới" means "not before", not "just now".
  const later = NOT_BEFORE.exec(value)?.groups?.rest;
  if (
    later &&
    !hasWord(['đã', 'vừa', 'rồi'], value) &&
    prefixBefore(later, action) === ''
  ) {
    return true;
  }
  // "tưới rồi" or "ngày 20 tháng 12 tôi đã phun" reports completed work.
  if (COMPLETED.test(value)) return false;
  if (FUTURE_RELATIVE.test(value)) return true;
  // Only relative future expressions are trusted here; a bare calendar date
  // rolls to next year and would otherwise hide work already done.
  if (ABSOLUTE_DATE.test(value)) return false;
  const today = toVietnamDateString();
  const day = parseVietnameseDate(value, today);
  if (!day || day <= today) return false;
  // parseVietnameseDate understands relative words only after this point.
  return true;
}

function comparable(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * True when the quoted part of a sentence is about work that has not happened.
 * A clause that reports the same work done wins: "hái 5 kg, còn lại chưa hái"
 * still reports the 5 kg. A question reports nothing.
 */
export function reportedNotDone(
  text: string,
  quote: string,
  action?: string,
): boolean {
  const key = comparable(quote);
  const clauses = splitActionClauses(text);
  const quoted = clauses.filter((clause) => {
    const part = comparable(clause);
    return part !== '' && (key.includes(part) || part.includes(key));
  });
  const about = (quoted.length > 0 ? quoted : clauses).filter((clause) =>
    hasAction(clause, action),
  );
  return (
    about.some((clause) => saidNotDone(clause, action)) &&
    !about.some(
      (clause) => !saidNotDone(clause, action) && !hasQuestionCue(clause),
    )
  );
}

/** Action name used by care events/input applications for one event type. */
function actionVerbForEvent(eventType: string | undefined): string | undefined {
  switch (normalizeText(eventType ?? '')) {
    case 'watering':
      return 'tưới';
    case 'weeding':
      return 'làm cỏ';
    case 'pruning':
      return 'tỉa';
    case 'manual_pest_removal':
      return 'bắt sâu';
    case 'observation':
      return 'kiểm tra';
    case 'feeding':
      return 'cho ăn';
    case 'weighing':
      return 'cân';
    case 'water_quality_check':
      return 'đo nước';
    case 'fertilizing':
      return 'bón';
    case 'pesticide_application':
      return 'phun';
    case 'vaccination':
      return 'tiêm';
    case 'harvest':
      return 'thu hoạch';
    default:
      return undefined;
  }
}

/**
 * The action of a sentence for a record item: the event verb, or any verb in
 * the item's own rawQuote. Used to pick the right clause in a multi-action
 * sentence.
 */
export function actionForItem(item: {
  intent?: string;
  slots?: Record<string, unknown>;
  rawQuote?: string;
}): string | undefined {
  const eventType =
    typeof item.slots?.eventType === 'string'
      ? item.slots.eventType
      : item.intent === 'record_harvest'
        ? 'harvest'
        : undefined;
  const fromEvent = actionVerbForEvent(eventType);
  if (fromEvent) return fromEvent;
  const quote = item.rawQuote?.trim();
  if (quote) {
    for (const verb of ACTION_VERBS) {
      if (verbPattern(verb).test(quote)) return verb;
    }
  }
  return undefined;
}
