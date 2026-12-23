import { saidApprox } from './slot-extraction.js';
import {
  hasQuestionCue,
  normalizeText,
  parseVietnameseNumber,
  VI_NUMBER_TOKEN_SOURCE,
} from './text.util.js';

export type HarvestQuality =
  'poor' | 'temporary' | 'fair' | 'good' | 'excellent';
export type HarvestPurpose = 'family' | 'sell' | 'gift';

export interface HarvestAmount {
  value: number;
  unit: string;
  approx: boolean;
  quote: string;
}

/** Spoken unit → stored unit; weights become kg so harvests can be added up. */
const UNITS: Record<string, { unit: string; factor: number }> = {
  'ki lo': { unit: 'kg', factor: 1 },
  kilo: { unit: 'kg', factor: 1 },
  kg: { unit: 'kg', factor: 1 },
  ky: { unit: 'kg', factor: 1 },
  ki: { unit: 'kg', factor: 1 },
  can: { unit: 'kg', factor: 1 },
  yen: { unit: 'kg', factor: 10 },
  ta: { unit: 'kg', factor: 100 },
  tan: { unit: 'kg', factor: 1000 },
  lang: { unit: 'kg', factor: 0.1 },
  gam: { unit: 'kg', factor: 0.001 },
  gram: { unit: 'kg', factor: 0.001 },
  g: { unit: 'kg', factor: 0.001 },
  bo: { unit: 'bó', factor: 1 },
  mo: { unit: 'mớ', factor: 1 },
  'qua trung': { unit: 'trứng', factor: 1 },
  trung: { unit: 'trứng', factor: 1 },
  qua: { unit: 'quả', factor: 1 },
  trai: { unit: 'quả', factor: 1 },
  bap: { unit: 'bắp', factor: 1 },
  cu: { unit: 'củ', factor: 1 },
  bong: { unit: 'bông', factor: 1 },
  nai: { unit: 'nải', factor: 1 },
  buong: { unit: 'buồng', factor: 1 },
  con: { unit: 'con', factor: 1 },
  lit: { unit: 'lít', factor: 1 },
};
export const HARVEST_UNITS = [
  ...new Set(Object.values(UNITS).map((entry) => entry.unit)),
];

/** Only digits may touch the unit ("3kg"); "5 bông" is not "5 bốn" + g. */
const AMOUNT = new RegExp(
  `(?<![\\d.,/])\\b(${VI_NUMBER_TOKEN_SOURCE})(?:\\s+|(?<=\\d))(${Object.keys(
    UNITS,
  )
    .sort((a, b) => b.length - a.length)
    .join('|')})\\b(?!\\s*/)(\\s+ruoi\\b)?`,
  'g',
);
/** Accents matter here: without them "hái" is the number two. */
const PICK_VERB =
  /(?<!\p{L})(?:thu hoạch|thu được|thu về|thu|hái|cắt|bẻ|nhổ|đào|vớt|nhặt|vắt|xuất chuồng|xuất bán|đánh bắt|kéo lưới)(?!\p{L})/iu;
const PLAIN_VERB = /\b(?:thu hoach|thu duoc|xuat chuong|xuat ban|danh bat)\b/;
/** Accents again: "cà chua" is not "chưa", "5 cân" is not "cần". */
const NOT_DONE =
  /(?<!\p{L})(?:chưa|không|đừng|sắp|sẽ|định|dự kiến|dự tính|nếu|muốn|cần|nên)(?!\p{L})[^,.;]*(?<!\p{L})(?:thu|hái|cắt|bẻ|nhổ|đào|vớt|nhặt|vắt|xuất)(?!\p{L})/iu;
const PLAIN_NOT_DONE =
  /(?:(?<!\bca )\bchua|\b(?:khong|sap|du kien|neu))\b[^,.;]*\b(?:thu|xuat|danh)\b/;
/** "bắt 20 con sâu", "đào 5 kg đất" are not a harvest. */
const NOT_PRODUCE =
  /(?:con|kg|cân|ký|lít|gam)\s+(?:sâu|ốc|chuột|rệp|phân|thuốc|cỏ|đất)(?!\p{L})/iu;

/** The amount that follows the picking verb, or the first one in the text. */
export function parseHarvestAmount(text: string): HarvestAmount | null {
  const nfc = text.normalize('NFC');
  const verb = PICK_VERB.exec(nfc);
  const tail = verb ? nfc.slice(verb.index + verb[0].length) : '';
  return amountIn(tail) ?? amountIn(nfc);
}

function amountIn(text: string): HarvestAmount | null {
  const normalized = normalizeText(text);
  for (const match of normalized.matchAll(AMOUNT)) {
    const [quote, rawNumber = '', rawUnit = '', half] = match;
    const unit = UNITS[rawUnit];
    const number = parseVietnameseNumber(rawNumber);
    if (!unit || number === null || number <= 0) continue;
    const value = (number + (half ? 0.5 : 0)) * unit.factor;
    return {
      value: Math.round(value * 1000) / 1000,
      unit: unit.unit,
      approx:
        saidApprox(text, quote.trim()) ||
        /\b(?:khoang|chung)\s*$/.test(normalized.slice(0, match.index)),
      quote: quote.trim(),
    };
  }
  return null;
}

/** True when the sentence reports produce already picked, with an amount. */
export function isHarvestReport(text: string): boolean {
  return text
    .normalize('NFC')
    .split(/[;!\n]+|(?<=\?)|\.(?!\d)/)
    .some((clause) => {
      const normalized = normalizeText(clause);
      return (
        (PICK_VERB.test(clause) || PLAIN_VERB.test(normalized)) &&
        !NOT_DONE.test(clause) &&
        !PLAIN_NOT_DONE.test(normalized) &&
        !NOT_PRODUCE.test(clause) &&
        !hasQuestionCue(clause) &&
        parseHarvestAmount(clause) !== null
      );
    });
}

/** Whole Vietnamese words, accents kept. */
export const word = (source: string) =>
  new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, 'iu');
const QUALITY: Array<[RegExp, HarvestQuality]> = [
  [word('rất tốt|rất đẹp|rất ngon|tuyệt vời'), 'excellent'],
  [word('khá'), 'fair'],
  [word('tốt|đẹp|ngon'), 'good'],
  [word('tạm|tạm được|trung bình|bình thường'), 'temporary'],
  [word('kém|xấu|hỏng|dập|thối'), 'poor'],
];
const NEGATED_GOOD = word('(?:không|chưa|chẳng)(?: được)? (?:tốt|đẹp|ngon)');

export function parseHarvestQuality(text: string): HarvestQuality | undefined {
  const nfc = text.normalize('NFC');
  if (NEGATED_GOOD.test(nfc)) return 'poor';
  return QUALITY.find(([pattern]) => pattern.test(nfc))?.[1];
}

/** Undefined when several purposes are said: the farmer decides, not the app. */
export function parseHarvestPurpose(text: string): HarvestPurpose | undefined {
  const nfc = text.normalize('NFC');
  const found: HarvestPurpose[] = [];
  if (word('nhà ăn|để ăn|ăn dần|gia đình|nấu ăn').test(nfc)) {
    found.push('family');
  }
  if (word('bán').test(nfc)) found.push('sell');
  if (word('biếu|tặng|cho hàng xóm').test(nfc)) found.push('gift');
  return found.length === 1 ? found[0] : undefined;
}

/** "hái hết", "hết vụ": nothing is left to look after. */
export function saidHarvestFinished(text: string): boolean {
  const normalized = normalizeText(text);
  return (
    /\b(?:thu hoach|thu|hai|cat|nho|dao|vot|xuat chuong|xuat ban|ban)\s+het\b|\b(?:het vu|ket thuc vu|lua cuoi|dot cuoi)\b/.test(
      normalized,
    ) && !/\b(?:chua|khong|sap|gan)\b[^,.;]*\b(?:het|cuoi)\b/.test(normalized)
  );
}
