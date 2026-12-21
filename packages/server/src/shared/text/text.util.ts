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

const QUESTION_CUE_PATTERN =
  /\?|\b(?:the nao|tai sao|la gi|bao nhieu|lam sao|co phai|khi nao|o dau|co nen|bao gio|duoc khong)\b/;
const ADVICE_CUE_PATTERN =
  /\bnen\s+(?:lam|tuoi|bon|phun|trong|cham soc|thu hoach|dung|mua|chon|tia|bat|phong|thay|doi)\b/;
const NEGATED_QUESTION_TAIL = /\bkhong\s*\??$/;

/** True when the utterance asks for information/advice rather than logging. */
export function hasQuestionCue(text: string): boolean {
  const normalized = normalizeText(text);
  return (
    QUESTION_CUE_PATTERN.test(normalized) ||
    ADVICE_CUE_PATTERN.test(normalized) ||
    NEGATED_QUESTION_TAIL.test(normalized)
  );
}

const COMPLETED_ACTION_CUE_PATTERN =
  /\b(?:da|vua|moi|roi|hom qua|hom kia|toi qua|sang nay|chieu nay)\b/;

/** True when the utterance states an action already happened. */
export function hasCompletedActionCue(text: string): boolean {
  return COMPLETED_ACTION_CUE_PATTERN.test(normalizeText(text));
}
