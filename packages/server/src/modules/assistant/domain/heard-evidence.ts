import { drugNames } from '../../../shared/safety/ai-output-safety.js';
import { hasAction, reportedNotDone } from '../../../shared/text/not-done.js';
import { normalizeText } from '../../../shared/text/text.util.js';

/**
 * ponytail: 0.35 is tuned from the first measured STT errors ("rời/dời" 0.33,
 * "núa/lúa" 0.33, "Giao muống/rau muống" 0.30 accepted; "ba xào/cải bẹ xanh"
 * rejected). Retune once real northern/central/southern recordings exist.
 */
export const MAX_MISHEARD_DISTANCE = 0.35;

export interface HeardCorrection {
  from: string;
  to: string;
}

export interface HeardClaim {
  heard: string;
  corrections: HeardCorrection[];
}

export interface HeardCheck {
  /** False when `heard` is not verbatim in the original transcript. */
  ok: boolean;
  /** Only the corrections that passed every rule. */
  corrections: HeardCorrection[];
  /** The full original sentence after accepted corrections. */
  understood: string;
  /** "không tưới", "chưa phun", "mai định phun"… */
  notDone: boolean;
}

const UNITS =
  /\b(?:kg|gam|g|lit|l|ml|m2|m²|met|met vuong|sao|cong|ha|hecta|ta|tan|yen|lang|can|bo|cay|con|qua|trai|thung|bao|chai|goi|cm|mm|phan tram|%)\b/;
const TIME_WORDS =
  /\b(?:hom nay|hom qua|hom kia|ngay|mai|mot|kia|tuan|thang|nam|sang|trua|chieu|toi|gio|luc|mua|dau vu|cuoi vu)\b/;
/** Accented on purpose: "đừng", "đúng" and "dùng" must stay different. */
const NEGATION_WORDS = /\b(?:không|chưa|chẳng|đừng|khong|chua|chang|ko)\b/iu;
const PRODUCT_WORDS =
  /\b(?:thuoc|phan bon|phan|che pham|san pham|hoat chat|khang sinh|vac xin|vackin)\b/;

/** NFC + lowercase + punctuation removed, Vietnamese diacritics kept. */
function comparable(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:()[\]{}"'“”‘’…\-–—]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function plain(value: string): string {
  return normalizeText(value)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(left: string, right: string): number {
  if (left === right) return 0;
  const rows = left.length + 1;
  const cols = right.length + 1;
  let previous = Array.from({ length: cols }, (_, index) => index);
  for (let row = 1; row < rows; row += 1) {
    const current = [row];
    for (let col = 1; col < cols; col += 1) {
      current[col] = Math.min(
        (previous[col] ?? 0) + 1,
        (current[col - 1] ?? 0) + 1,
        (previous[col - 1] ?? 0) + (left[row - 1] === right[col - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[cols - 1] ?? 0;
}

function distanceRatio(left: string, right: string): number {
  const a = plain(left);
  const b = plain(right);
  if (!a || !b) return 1;
  return levenshtein(a, b) / Math.max(a.length, b.length);
}

function hasProtectedToken(value: string): boolean {
  if (/\d/.test(value)) return true;
  if (NEGATION_WORDS.test(value)) return true;
  if (drugNames(value).length > 0) return true;
  const unaccented = normalizeText(value);
  return (
    UNITS.test(unaccented) ||
    TIME_WORDS.test(unaccented) ||
    PRODUCT_WORDS.test(unaccented)
  );
}

function caseInsensitiveContains(transcript: string, heard: string): boolean {
  const haystack = comparable(transcript);
  const needle = comparable(heard);
  return needle.length > 0 && haystack.includes(needle);
}

function replaceFirst(source: string, from: string, to: string): string {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(escaped, 'iu');
  return source.normalize('NFC').replace(pattern, to);
}

const MAYBE_NOT_DONE =
  /(?<!\p{L})(?:không|chưa|chẳng|đừng|ko|k|trừ|định|sẽ|sắp|chuẩn bị|mai|mốt|sau|tới)(?!\p{L})/iu;

/**
 * "Tưới rau muống và cải ngọt" quoted for the second bed as "tưới cải ngọt":
 * the words of one shared job with the other beds left out. Not accepted when
 * the sentence may say something was not done, or when another job is skipped.
 */
function leavesOutOtherBeds(transcript: string, heard: string): boolean {
  const said = transcript.normalize('NFC');
  if (MAYBE_NOT_DONE.test(said)) return false;
  const words = comparable(heard).split(' ');
  return words.slice(1).some((_, index) => {
    const [start, end] = [
      words.slice(0, index + 1),
      words.slice(index + 1),
    ].map((part) =>
      part
        .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+'),
    );
    const gap = new RegExp(
      `(?<!\\p{L})${start}((?:[\\s,]+[\\p{L}\\p{N}]+){1,12}?)(?:\\s*,|\\s+(?:và|với|cùng))\\s+${end}(?!\\p{L})`,
      'iu',
    ).exec(said)?.[1];
    return gap !== undefined && !hasAction(gap);
  });
}

/**
 * Decides which parts of a model's reading may be trusted. Pure: same input
 * and vocabulary give the same answer, with no I/O or model call.
 */
export function checkHeard(
  transcript: string,
  claim: HeardClaim,
  options: { vocabulary: readonly string[]; mayCorrect: boolean },
): HeardCheck {
  if (
    !caseInsensitiveContains(transcript, claim.heard) &&
    !leavesOutOtherBeds(transcript, claim.heard)
  ) {
    return {
      ok: false,
      corrections: [],
      understood: transcript,
      notDone: false,
    };
  }
  const vocabulary = new Set(
    options.vocabulary.map((entry) => comparable(entry)).filter(Boolean),
  );
  const corrections: HeardCorrection[] = [];
  if (options.mayCorrect) {
    for (const correction of claim.corrections) {
      const from = correction.from?.trim();
      const to = correction.to?.trim();
      if (!from || !to) continue;
      if (!caseInsensitiveContains(transcript, from)) continue;
      const toKey = comparable(to);
      if (!vocabulary.has(toKey)) continue;
      if (distanceRatio(from, to) > MAX_MISHEARD_DISTANCE) continue;
      if (hasProtectedToken(from) || hasProtectedToken(to)) continue;
      corrections.push({ from, to });
    }
  }
  let understood = transcript.normalize('NFC');
  for (const correction of corrections) {
    understood = replaceFirst(understood, correction.from, correction.to);
  }
  return {
    ok: true,
    corrections,
    understood,
    notDone: reportedNotDone(transcript, claim.heard),
  };
}

/**
 * The model may only fill a free-text field with words the user actually said
 * (after accepted corrections). Everything else becomes null so capture asks.
 */
export function supportedBy(
  understood: string,
  value: string | null | undefined,
): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const haystack = comparable(understood);
  const needle = comparable(trimmed);
  if (!needle) return null;
  const bounded =
    haystack === needle ||
    haystack.startsWith(`${needle} `) ||
    haystack.endsWith(` ${needle}`) ||
    haystack.includes(` ${needle} `);
  return bounded ? trimmed : null;
}
