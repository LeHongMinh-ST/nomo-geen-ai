import {
  detectEditIntent,
  isEditIntent,
  isOutsideEditCommand,
  mentionsReschedule,
} from '../../../shared/text/edit-command.js';
import type { IntentExtractionResult } from './ai.ports.js';

/**
 * Applied to every provider's output: an edit command must never be read as
 * logging the action it mentions ("dời lịch tưới" is not "đã tưới").
 */
export function guardEditCommands(
  text: string,
  result: IntentExtractionResult,
): IntentExtractionResult {
  const detected = detectEditIntent(text);
  if (!detected && mentionsReschedule(text)) {
    // "Đừng dời lịch tưới": nothing to move, and nothing was watered either.
    const items = result.items.filter(
      (item) =>
        !['log_care_event', 'record_input_application'].includes(item.intent) ||
        isOutsideEditCommand(text, item.rawQuote),
    );
    if (items.length === result.items.length) return result;
    if (items.length > 0) return { ...result, items };
    return {
      ...result,
      items: [
        { intent: 'uncertain', slots: {}, confidence: 0.3, rawQuote: text },
      ],
      mode: 'UNCERTAIN',
      confidence: 0.3,
    };
  }
  const items = detected
    ? [
        {
          intent: detected,
          slots:
            result.items.find((item) => item.intent === detected)?.slots ?? {},
          // Matched by rule, so it outranks whatever the model was sure of.
          confidence: 1,
          rawQuote: text.trim(),
        },
        ...result.items.filter(
          (item) =>
            item.intent !== detected &&
            item.intent !== 'uncertain' &&
            isOutsideEditCommand(text, item.rawQuote),
        ),
      ]
    : result.items;
  const top = [...items].sort(
    (left, right) => right.confidence - left.confidence,
  )[0];
  if (!top || !isEditIntent(top.intent)) return result;
  return {
    ...result,
    items,
    mode: top.intent === 'reschedule_care_task' ? 'LOG' : 'PROFILE',
    confidence: top.confidence,
  };
}
