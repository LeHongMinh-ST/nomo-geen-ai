import { normalizeText } from '../text/text.util.js';

/** Refusal wording shared by the planner and the web fallback. */
export const OUT_OF_SCOPE_ANSWER =
  'Mình chỉ trả lời về trồng trọt, chăn nuôi, thủy sản và thời tiết. Bạn hỏi lại trong phạm vi này giúp mình nhé.';
export const OUT_OF_SCOPE_PREFIX =
  'Mình chỉ trả lời về trồng trọt, chăn nuôi, thủy sản và thời tiết.';
export const ASSISTANT_SCOPE_POLICY_VERSION = 'assistant-scope.v1';

/**
 * Explicit phrase only, for the planner-bypass advisory path. The tool planner
 * owns broader weather intent; this check must not guess from accents stripped
 * by normalizeText (nong/nóng, mua/mưa).
 */
export function hasExplicitWeatherPhrase(text: string): boolean {
  return /\bthoi tiet\b/.test(normalizeText(text));
}

/** The web prompt uses this exact opening when the question is out of scope. */
export function isScopeRefusalText(text: string): boolean {
  return normalizeText(text).startsWith(normalizeText(OUT_OF_SCOPE_PREFIX));
}
