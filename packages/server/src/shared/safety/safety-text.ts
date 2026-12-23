import { normalizeText } from '../text/text.util.js';

/**
 * Request to prescribe a dose, treatment regimen or usage instructions for a
 * pesticide/chemical/vaccine/fertilizer not in an approved catalog. This is
 * deliberately narrow: questions about the consequence of an application that
 * was already recorded (e.g. "đã phun hôm qua, bao giờ thu hoạch?") must pass
 * through to the safety decision/data flow instead of being refused by regex.
 */
const PRESCRIPTION_PATTERNS: RegExp[] = [
  /\b(lieu|lieu luong|dose)\b/,
  /\b(ke don|ke lieu|phac do|don thuoc|cong thuc pha|pha thuoc|pha bao nhieu|huong dan (dung|su dung) thuoc|cach dung thuoc|dung thuoc|su dung thuoc|chon thuoc|loai thuoc|thuoc gi|nen dung thuoc|mua thuoc|bien phap hoa hoc)\b/,
  /\b(phun|bon|tiem|uong)\b.*\b(bao nhieu|may (gam|ml|lit|chai|goi|binh|nap|thia|muong|bao|kg|can)|the nao)\b/,
  /\b(?:may|bao nhieu)\s+(?:gam|ml|lit|l|kg|g|goi|chai|binh|nap|thia|muong|bao|can|tan)\b/,
  /\b(thuoc|hoa chat|vac xin|khang sinh|bon phan|phan bon|phan hoa hoc)\b.*\b(thuoc gi|loai (nao|gi)|nao (tot|phu hop|duoc)|bao nhieu|may (gam|ml|lit|kg|chai|goi)|cach dung)\b/,
  /\b(thuoc|hoa chat|vac xin|khang sinh|bon phan|phan bon|phan hoa hoc)\s+(nao|gi)\b/,
  /\bhoat chat\b.*\b(gi|nao|tot|phu hop|tri|dung|su dung|chon|bao nhieu|lieu)\b/,
  /\b(dung|su dung|chon|tri|phun|bon|mua)\b.*\bhoat chat\b/,
  /\bhuong dan\s+(phun|bon|pha|tron|tiem|dung|su dung)\b/,
  /\bbao nhieu\s+(nuoc|lit|ml|gam|kg|chai|goi|muong|lieu|thuoc|phan)\b.*\b(phun|bon|tiem|pha|tron|binh phun)\b/,
  /\bbao nhieu\b.*\bbinh phun\b/,
  /\b(thuoc|hoa chat|vac xin|khang sinh|bon phan|phan bon|phan hoa hoc)\b(?:\s+\w+){0,6}\s+(la gi|gi|nao|nao tot|nao phu hop|loai nao|loai gi)\b/,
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

export function isPrescriptionRequest(text: string): boolean {
  // "dữ liệu", "tài liệu", "vật liệu" normalize to a `lieu` token but are
  // not doses; remove those compounds before the dose patterns run.
  const said = normalizeText(text).replace(
    /\b(?:du|tai|vat|nguyen|nhien|phu|tu)\s+lieu\b/g,
    ' ',
  );
  const rest = said.replace(NOTHING_USED, ' ');
  // Any question left in the sentence keeps the full, stricter reading.
  const normalized =
    STILL_ASKING.test(rest) || text.includes('?') ? said : rest;
  return PRESCRIPTION_PATTERNS.some((pattern) => pattern.test(normalized));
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
  'Mình chưa thể kết luận thu hoạch vì còn lần bón hoặc phun chưa lưu. Bạn lưu lần phun này xong mình mới tính được ngày hái.';
