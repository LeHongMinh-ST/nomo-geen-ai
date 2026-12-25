import { normalizeText } from '../../../shared/text/text.util.js';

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
