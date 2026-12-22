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

export function isPrescriptionRequest(text: string): boolean {
  const normalized = normalizeText(text);
  return PRESCRIPTION_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function isApplicationConsequenceQuestion(text: string): boolean {
  const normalized = normalizeText(text);
  return (
    APPLICATION_TERMS.test(normalized) && CONSEQUENCE_TERMS.test(normalized)
  );
}

export const SAFETY_BLOCK_PATTERN = new RegExp(
  PRESCRIPTION_PATTERNS.map((pattern) => pattern.source).join('|'),
);
