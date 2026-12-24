import { isHarvestReport } from '../../../shared/text/harvest-text.js';
import { hasQuestionCue } from '../../../shared/text/text.util.js';
import type { IntentExtractionResult } from './ai.ports.js';

const MISREAD_AS = ['log_care_event', 'update_production_unit', 'uncertain'];

/**
 * "Hái 5 kg cải" is a harvest even when the model calls it a care note, and
 * "hái được chưa?" is a safety question even when the model calls it a harvest.
 */
export function guardHarvestReports(
  text: string,
  result: IntentExtractionResult,
): IntentExtractionResult {
  const reported = isHarvestReport(text);
  const claimed = result.items.some((item) => item.intent === 'record_harvest');
  if (claimed && !reported && hasQuestionCue(text)) {
    const items = result.items.map((item) =>
      item.intent === 'record_harvest'
        ? { ...item, intent: 'safety_check' as const }
        : item,
    );
    return { ...result, items, mode: 'SAFETY_CHECK' };
  }
  if (!reported || claimed) return result;
  // A sentence can report several things; only replace what covers the harvest.
  const kept = result.items.filter(
    (item) =>
      !MISREAD_AS.includes(item.intent) ||
      (item.rawQuote !== undefined &&
        item.rawQuote.trim() !== text.trim() &&
        !isHarvestReport(item.rawQuote)),
  );
  return {
    ...result,
    items: [
      {
        intent: 'record_harvest',
        slots: {},
        // Matched by rule, so it outranks whatever the model was sure of.
        confidence: 1,
        rawQuote: text.trim(),
      },
      ...kept,
    ],
    mode: 'LOG',
    confidence: 1,
  };
}
