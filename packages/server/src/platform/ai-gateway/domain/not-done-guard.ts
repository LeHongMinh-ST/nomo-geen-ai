import {
  actionForItem,
  reportedNotDone,
} from '../../../shared/text/not-done.js';
import type { IntentExtractionResult } from './ai.ports.js';

const RECORDING_INTENTS: Record<string, true> = {
  log_care_event: true,
  record_input_application: true,
  record_harvest: true,
};

/**
 * A record tool is only for work already done. A negated or intended action
 * is dropped from the extraction; planting, rescheduling and planned dates
 * are valid future work and never pass through this guard.
 */
export function guardNotDone(
  text: string,
  result: IntentExtractionResult,
): IntentExtractionResult {
  const kept = result.items.filter(
    (item) =>
      !RECORDING_INTENTS[item.intent] ||
      !reportedNotDone(
        text,
        item.rawQuote?.trim() || text,
        actionForItem(item),
      ),
  );
  if (kept.length === result.items.length) return result;
  if (kept.length > 0) {
    return { ...result, items: kept };
  }
  return {
    ...result,
    items: [
      { intent: 'uncertain', slots: {}, confidence: 0.3, rawQuote: text },
    ],
    mode: 'UNCERTAIN',
    confidence: 0.3,
  };
}
