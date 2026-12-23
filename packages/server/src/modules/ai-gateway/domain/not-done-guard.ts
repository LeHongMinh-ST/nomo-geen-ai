import {
  actionForItem,
  saidNotDone,
  splitActionClauses,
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
  const clauses = splitActionClauses(text);
  const dropped = new Set<number>();
  const items = result.items.map((item, index) => {
    if (!RECORDING_INTENTS[item.intent]) return item;
    const action = actionForItem(item);
    const quote = item.rawQuote?.trim() || text;
    // Prefer the clause the model quoted; otherwise the clause naming the
    // action. Whole-sentence quotes fall back to any non-done action clause.
    const scoped = clauses.filter(
      (clause) => quote.includes(clause) || clause.includes(quote),
    );
    const candidates =
      scoped.length > 0
        ? scoped
        : clauses.filter((clause) =>
            action ? clause.toLowerCase().includes(action) : true,
          );
    const notDone = candidates.some((clause) => saidNotDone(clause, action));
    if (notDone) {
      dropped.add(index);
      return item;
    }
    return item;
  });
  if (dropped.size === 0) return result;
  const kept = items.filter((_, index) => !dropped.has(index));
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
