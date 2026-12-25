import { chemicalUseSignals } from '../../../shared/safety/safety-text.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { OUT_OF_SCOPE_PREFIX } from '../domain/assistant-scope.js';

/**
 * "Bón phân nào tốt?" may be answered with a kind of fertilizer; amounts found
 * on the web are left out, because asking for them is refused.
 */
export function withoutFertilizerDoses(
  question: string,
  answer: string,
): string {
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
    .filter((sentence) => chemicalUseSignals(sentence).doses.length === 0)
    .join(' ')
    .trim();
}

/** The web prompt uses this exact opening when the question is out of scope. */
export function isScopeRefusalText(text: string): boolean {
  return normalizeText(text).startsWith(normalizeText(OUT_OF_SCOPE_PREFIX));
}
