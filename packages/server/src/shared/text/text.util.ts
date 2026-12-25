import { createHash } from 'node:crypto';

export function sha256Hex(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Lowercase and strip Vietnamese diacritics for deterministic matching. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSlug(value: string): string {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Số tiếng Việt dạng chữ số (1.000; 1,5; 1/2) hoặc chữ (nửa, hai chục,
 * một nghìn...). Dùng cho mọi parser text thay vì tự đoán dấu chấm.
 */
export const VI_NUMBER_TOKEN_SOURCE =
  '(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+\\s*\\/\\s*\\d+|\\d+(?:[.,]\\d+)?|nua|ruoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi|lam|linh|chuc|tram|nghin)(?:\\s+(?:muoi|lam|linh|chuc|tram|nghin|nua|ruoi|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin))*';

const VI_NUMBER_WORD_UNITS: Record<string, number> = {
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  tu: 4,
  nam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
};

const DIGIT_WORDS: Record<string, number> = {
  không: 0,
  một: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  tư: 4,
  năm: 5,
  sáu: 6,
  bảy: 7,
  bẩy: 7,
  tám: 8,
  chín: 9,
};
const SPOKEN_DECIMAL = (() => {
  const digit = Object.keys(DIGIT_WORDS).join('|');
  const number = `${digit}|mốt|mười|mươi|lăm|linh|trăm|\\d+`;
  return new RegExp(
    `(?<!\\p{L})((?:${number})(?:\\s+(?:${number}))*)\\s+phẩy\\s+(${digit}|\\d+)(?!\\p{L})(?!\\s+(?:${number})(?!\\p{L}))`,
    'giu',
  );
})();

/** "Một phẩy năm cân" → "1.5 cân". Longer decimals stay as they were said. */
export function spokenDecimals(text: string): string {
  return text
    .normalize('NFC')
    .replace(SPOKEN_DECIMAL, (said, whole: string, part: string) => {
      const left =
        DIGIT_WORDS[whole.toLowerCase()] ?? parseVietnameseNumber(whole);
      const right = DIGIT_WORDS[part.toLowerCase()] ?? part;
      return left === null ? said : `${left}.${right}`;
    });
}

export function parseVietnameseNumber(raw: string): number | null {
  const text = normalizeText(raw).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(text)) {
    const value = Number(text.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(value) ? value : null;
  }
  if (/^\d+(?:[.,]\d+)?$/.test(text)) {
    const value = Number(text.replace(',', '.'));
    return Number.isFinite(value) ? value : null;
  }
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(text);
  if (fraction?.[1] && fraction[2]) {
    const denominator = Number(fraction[2]);
    if (!denominator) return null;
    const value = Number(fraction[1]) / denominator;
    return Number.isFinite(value) ? value : null;
  }
  const tokens = text.split(' ');
  if (tokens.some((token) => !isNumberWordToken(token))) return null;
  let total = 0;
  let current = 0;
  let seen = false;
  for (const token of tokens) {
    const unit = VI_NUMBER_WORD_UNITS[token];
    if (unit !== undefined) {
      if (seen && current >= 10 && current % 10 === 0) current += unit;
      else current = unit;
      seen = true;
      continue;
    }
    if (token === 'nua') {
      if (!seen) current = 0.5;
      else if (current === 1) current = 0.5;
      else current += 0.5;
      seen = true;
      continue;
    }
    if (token === 'ruoi') {
      if (!seen) return null;
      current += 0.5;
      continue;
    }
    if (token === 'linh') continue;
    if (token === 'lam') {
      if (!seen) return null;
      current += 5;
      continue;
    }
    if (token === 'muoi' || token === 'chuc') {
      current = (current || 1) * 10;
      seen = true;
      continue;
    }
    if (token === 'tram') {
      total += (current || 1) * 100;
      current = 0;
      seen = true;
      continue;
    }
    if (token === 'nghin') {
      total += (current || 1) * 1000;
      current = 0;
      seen = true;
      continue;
    }
    return null;
  }
  return seen ? total + current : null;
}

function isNumberWordToken(token: string): boolean {
  return (
    token === 'nua' ||
    token === 'ruoi' ||
    token === 'muoi' ||
    token === 'lam' ||
    token === 'linh' ||
    token === 'chuc' ||
    token === 'tram' ||
    token === 'nghin' ||
    VI_NUMBER_WORD_UNITS[token] !== undefined
  );
}

const QUESTION_CUE_PATTERN =
  /\?|\b(?:the nao|nhu nao|tai sao|la gi|bao nhieu|lam sao|co phai|khi nao|o dau|co nen|bao gio|duoc khong)\b/;
const ADVICE_CUE_PATTERN =
  /\bnen\s+(?:lam|tuoi|bon|phun|trong|cham soc|thu hoach|dung|mua|chon|tia|bat|phong|thay|doi)\b/;
const NEGATED_QUESTION_TAIL = /\bkhong\s*\??$/;
/** "Mai có mưa không nhỉ", "hái được chưa ạ": the same with a polite ending. */
const SOFT_QUESTION_TAIL =
  /\b(?:co\s.*\b(?:khong|ko)|duoc chua)(?:\s+(?:nhi|a|vay|the|ha|ta|day))*[.!]*$/;

const HOW_TO =
  /^(?:(?:cho|xin|hoi|toi|minh|em|muon|can|biet|chi|bay|day|giup|ve|a|oi|voi|tim hieu)\s+)*(?:cach(?! ly\b| day\b)|ky thuat|kinh nghiem|quy trinh|bi quyet|huong dan)\s+\S/;

/** "Cách nuôi vịt đẻ": wants to learn, spoken without a question mark. */
export function asksHowTo(text: string): boolean {
  return HOW_TO.test(normalizeText(text));
}

/** True when the utterance asks for information/advice rather than logging. */
export function hasQuestionCue(text: string): boolean {
  const normalized = normalizeText(text);
  return (
    QUESTION_CUE_PATTERN.test(normalized) ||
    HOW_TO.test(normalized) ||
    ADVICE_CUE_PATTERN.test(normalized) ||
    NEGATED_QUESTION_TAIL.test(normalized) ||
    SOFT_QUESTION_TAIL.test(normalized)
  );
}

const COMPLETED_ACTION_CUE_PATTERN =
  /\b(?:da|vua|moi|roi|hom qua|hom kia|toi qua|sang nay|chieu nay)\b/;

/** True when the utterance states an action already happened. */
export function hasCompletedActionCue(text: string): boolean {
  return COMPLETED_ACTION_CUE_PATTERN.test(normalizeText(text));
}
