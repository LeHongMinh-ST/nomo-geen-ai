import { normalizeText } from '../text/text.util.js';

/**
 * Request to prescribe a dose, treatment regimen or usage instructions for a
 * pesticide/chemical/vaccine/fertilizer not in an approved catalog. This is
 * deliberately narrow: "bón phân nào tốt cho cải ngọt?" asks for a kind of
 * fertilizer, which an article may answer, while its dose stays refused; questions about the consequence of an application that
 * was already recorded (e.g. "đã phun hôm qua, bao giờ thu hoạch?") must pass
 * through to the safety decision/data flow instead of being refused by regex.
 */
const PRESCRIPTION_PATTERNS: RegExp[] = [
  /\b(lieu|lieu luong|dose)\b/,
  /\b(ke don|ke lieu|phac do|don thuoc|cong thuc pha|pha thuoc|pha bao nhieu|huong dan (dung|su dung) thuoc|cach dung thuoc|dung thuoc|su dung thuoc|chon thuoc|loai thuoc|thuoc gi|nen dung thuoc|mua thuoc|bien phap hoa hoc)\b/,
  /\b(phun|bon|tiem|uong)\b.*\b(bao nhieu|may (gam|ml|lit|chai|goi|binh|nap|thia|muong|bao|kg|ky|ki|can|ta|yen|lang)|the nao)\b/,
  /\b(?:may|bao nhieu)\s+(?:gam|ml|lit|l|kg|ky|ki|g|goi|chai|binh|nap|thia|muong|bao|can|tan)\b/,
  /\b(thuoc|hoa chat|vac xin|khang sinh)\b.*\b(thuoc gi|loai (nao|gi)|nao (tot|phu hop|duoc)|bao nhieu|may (gam|ml|lit|kg|ky|ki|can|chai|goi)|cach dung)\b/,
  /\b(bon phan|phan bon|phan hoa hoc)\b.*\b(thuoc gi|bao nhieu|may (gam|ml|lit|kg|ky|ki|can|chai|goi)|cach dung)\b/,
  /\b(thuoc|hoa chat|vac xin|khang sinh)\s+(nao|gi)\b/,
  /\bhoat chat\b.*\b(gi|nao|tot|phu hop|tri|dung|su dung|chon|bao nhieu|lieu)\b/,
  /\b(dung|su dung|chon|tri|phun|bon|mua)\b.*\bhoat chat\b/,
  /\bhuong dan\s+(phun|bon|pha|tron|tiem|dung|su dung)\b/,
  /\bbao nhieu\s+(nuoc|lit|ml|gam|kg|chai|goi|muong|lieu|thuoc|phan)\b.*\b(phun|bon|tiem|pha|tron|binh phun)\b/,
  /\bbao nhieu\b.*\bbinh phun\b/,
  /\b(thuoc|hoa chat|vac xin|khang sinh)\b(?:\s+\w+){0,6}\s+(la gi|gi|nao|nao tot|nao phu hop|loai nao|loai gi)\b/,
];

const APPLICATION_TERMS =
  /\b(phun|bon|tiem|uong thuoc|hoa chat|thuoc tru|thuoc bao ve|phan bon)\b/;

const CONSEQUENCE_TERMS =
  /\b(bao gio|bao lau|khi nao|con bao lau|con may ngay|cach ly|thu hoach|an toan|duoc thu hoach|cho phep thu hoach|han thu hoach)\b/;

/** "Còn mấy ngày cách ly?", "hết cách ly chưa?": asks about this garden. */
const WITHHOLD_LEFT =
  /\b(?:con|het|qua|du|xong)\b(?: \S+){0,4} cach ly\b|\bcach ly\b(?: \S+){0,4} (?:con|het|xong|chua)\b/;

/** "chưa dùng thuốc gì" reports what was not done; "gì" asks nothing here. */
const NOTHING_USED =
  /\b(?:chua|khong|chang)(?: (?:tung|he|co))?(?: (?:dung|su dung|phun|bon|xit))(?: (?:thuoc|phan bon|phan|hoa chat))+(?: (?:tru sau|hoa hoc|bao ve thuc vat))?(?: hay (?:thuoc|phan bon|phan|hoa chat))? (?:gi|nao)\b(?: (?:ca|het|khac))?/g;
const STILL_ASKING =
  /\?|\b(?:gi|nao|sao|nen|can|bao nhieu|the nao|duoc khong)\b/;

/** "Phân bón lá thuộc loại nào?", "bệnh này thuộc nhóm gì?" sorts things. */
const CLASSIFIES =
  /(?<!\p{L})thuộc\s+(?:loại|nhóm|họ|dạng|giống)(?:\s+(?:thuốc|phân|bệnh|cây))?\s+(?:nào|gì)(?!\p{L})/giu;
const USES =
  /\b(?:phun|xit|pha|tron|tiem|uong|dung|su dung|chon|tri|(?<!ca )chua|nen|lieu|bon (?!phan|la|goc|lot|thuc))\b/;
/** "Bón phân lúc nào là tốt nhất?" asks when, not which one. */
const ASKS_WHEN =
  /\b(?:luc|khi|ngay|gio|buoi|mua|vu|thang|thoi diem|giai doan) nao\b/g;

/** "Giá thuốc trừ sâu bao nhiêu một chai": money, not a dose. */
function asksPrice(text: string, normalized: string): boolean {
  return (
    (/(?<!\p{L})giá(?!\p{L})/iu.test(text) ||
      /\b(?:gia ca|gia tien|bao nhieu tien)\b/.test(normalized)) &&
    !USES.test(normalized) &&
    !/\b(?:gi|nao)\b/.test(normalized)
  );
}

export function isPrescriptionRequest(rawText: string): boolean {
  const accented = rawText.normalize('NFC');
  if (asksPrice(accented, normalizeText(accented))) return false;
  const text = USES.test(normalizeText(accented))
    ? accented
    : accented.replace(CLASSIFIES, ' ');
  // "dữ liệu", "tài liệu", "vật liệu" normalize to a `lieu` token but are
  // not doses; remove those compounds before the dose patterns run.
  const said = normalizeText(text).replace(
    /\b(?:du|tai|vat|nguyen|nhien|phu|tu)\s+lieu\b/g,
    ' ',
  );
  const rest = said.replace(NOTHING_USED, ' ');
  // Any question left in the sentence keeps the full, stricter reading.
  const normalized = (
    STILL_ASKING.test(rest) || text.includes('?') ? said : rest
  ).replace(ASKS_WHEN, ' ');
  return PRESCRIPTION_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * "Bón phân nào tốt?" may be answered with a kind of fertilizer; amounts found
 * on the web are left out, because asking for them is refused.
 */
export function withoutFertilizerDoses(question: string, answer: string) {
  const said = question.normalize('NFC');
  // "Bốn con gà" is not "bón" once it has its accents.
  const aboutFertilizer = /[^ -~]/.test(said)
    ? /(?<!\p{L})(?:bón|phân (?:bón|nào|gì|hóa học|hoá học)|loại phân)(?!\p{L})/iu
    : /\b(?:bon phan|phan bon|phan (?:nao|gi|hoa hoc)|loai phan)\b/i;
  const price =
    /(?<!\p{L})(?:giá|bao nhiêu tiền)(?!\p{L})/iu.test(said) &&
    !/(?<!\p{L})(?:nào|gì)(?!\p{L})/iu.test(said);
  if (!aboutFertilizer.test(said) || price) {
    return answer;
  }
  return answer
    .split(/(?<=[.!?;])\s+|\n+/)
    .filter((sentence) => doseTokens(sentence).length === 0)
    .join(' ')
    .trim();
}

/** "Bao giờ bón lại?" asks for the next round, not when it is safe to eat. */
const NEXT_ROUND =
  /\b(?:phun|bon|tiem|xit)(?: phan| thuoc)? (?:lai|tiep|them|lan (?:hai|2|nua|sau|tiep))\b/;
const SAFETY_TERMS =
  /\b(?:cach ly|thu hoach|an toan|an duoc|hai duoc|ban duoc|duoc (?:an|hai|ban|cat)|con may ngay)\b/;

export function isApplicationConsequenceQuestion(text: string): boolean {
  const normalized = normalizeText(text);
  if (NEXT_ROUND.test(normalized) && !SAFETY_TERMS.test(normalized)) {
    return false;
  }
  return (
    (APPLICATION_TERMS.test(normalized) &&
      CONSEQUENCE_TERMS.test(normalized)) ||
    WITHHOLD_LEFT.test(normalized)
  );
}

export const SAFETY_BLOCK_PATTERN = new RegExp(
  PRESCRIPTION_PATTERNS.map((pattern) => pattern.source).join('|'),
);

/** Fixed answer while an input application draft is still unconfirmed. */
export const UNSAVED_SPRAY_ANSWER =
  'Còn lần bón phân hoặc dùng thuốc chưa lưu nên mình chưa nói được bao giờ thu hoạch được. Bạn lưu lần đó trước nhé.';

export interface ChemicalUseSignals {
  doses: string[];
  mentions: boolean;
}

/**
 * Doses and chemical-use wording in one pass. Chemical use written for one
 * crop must not be passed on to another.
 */
export function chemicalUseSignals(
  input: string | string[],
): ChemicalUseSignals {
  const text = Array.isArray(input) ? input.join('\n') : input;
  const doses = doseTokens(text);
  return {
    doses,
    mentions:
      doses.length > 0 ||
      /\b(phun|hoat chat|thuoc (?:tru|diet|dac tri|goc|hoa hoc|bao ve|bvtv))\b/.test(
        normalizeText(text),
      ),
  };
}

const DOSE_UNIT_SOURCE =
  'ml|lit|l|kg|g|gam|mg|goi|chai|binh|nap|thia|muong|bao|tan';
/** "6-7 kg" names both ends, so either one counts as said by the source. */
const DOSE_RANGE = new RegExp(
  `(\\d+(?:[.,]\\d+)?)\\s*(?:-|–|den)\\s*(\\d+(?:[.,]\\d+)?)\\s*(${DOSE_UNIT_SOURCE})\\b`,
  'g',
);
const DOSE_TOKEN_PATTERN = new RegExp(
  `\\b(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+\\s*\\/\\s*\\d+|\\d+(?:[.,]\\d+)?)\\s*(${DOSE_UNIT_SOURCE})\\b`,
  'g',
);

function canonicalDoseNumber(raw: string): string {
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(raw.replace(/\s+/g, ' '));
  if (fraction?.[1] && fraction[2]) {
    const denominator = Number(fraction[2]);
    if (!denominator) return raw;
    return String(Number((Number(fraction[1]) / denominator).toFixed(4)));
  }
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(raw)) {
    return String(Number(raw.replace(/\./g, '').replace(',', '.')));
  }
  return String(Number(raw.replace(',', '.')));
}

function canonicalDoseUnit(unit: string): string {
  if (unit === 'lit' || unit === 'l') return 'l';
  if (unit === 'gam' || unit === 'g') return 'g';
  return unit;
}

function doseTokens(text: string): string[] {
  const normalized = normalizeText(text).replace(DOSE_RANGE, '$1 $3 $2 $3');
  const tokens: string[] = [];
  for (const match of normalized.matchAll(DOSE_TOKEN_PATTERN)) {
    const rawNumber = match[1];
    const rawUnit = match[2];
    if (!rawNumber || !rawUnit) continue;
    const number = canonicalDoseNumber(rawNumber);
    if (number === 'NaN') continue;
    tokens.push(`${number}${canonicalDoseUnit(rawUnit)}`);
  }
  return tokens;
}
