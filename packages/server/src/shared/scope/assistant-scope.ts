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

const HUMAN_ILLNESS =
  /\b(?:dau (?:bung|dau|lung|rang|hong|da day|khop|mat)|nhuc dau|cam cum|so mui|viem hong|mat ngu|tieu duong|huyet ap)\b/;
const FARM_LIFE =
  /\b(?:con|dan|heo|lon|ga|vit|ngan|ngong|bo|be|nghe|trau|de|cuu|cho|meo|tho|cut|chim|ca|tom|cua|ech|ong|tam|cay|rau|lua|vat nuoi|gia suc|gia cam|thu y)\b/;

/** "Đau bụng uống thuốc gì" is about a person; any animal keeps it a farm one. */
export function asksHumanMedicine(text: string): boolean {
  const normalized = normalizeText(text);
  return (
    HUMAN_ILLNESS.test(normalized) &&
    /\b(?:thuoc|uong|lam sao|benh gi)\b/.test(normalized) &&
    !FARM_LIFE.test(normalized)
  );
}

/** The web prompt uses this exact opening when the question is out of scope. */
export function isScopeRefusalText(text: string): boolean {
  return normalizeText(text).startsWith(normalizeText(OUT_OF_SCOPE_PREFIX));
}
