import { parseVietnameseDate } from '../../../shared/text/edit-command.js';
import {
  hasCompletedActionCue,
  hasQuestionCue,
  normalizeText,
} from '../../../shared/text/text.util.js';
import { toVietnamDateString } from '../../../shared/time/vietnam-time.js';

const WANTS_TO_PLANT =
  /(?<!\p{L})(?:muốn|định|dự định|dự kiến|tính|sắp|sẽ|chuẩn bị)\s+(?:bắt đầu\s+)?(?:trồng|gieo)(?!\p{L})/iu;
const WANTS_TO_PLANT_PLAIN =
  /\b(?:muon|dinh|du dinh|du kien|sap|se|chuan bi)\s+(?:bat dau\s+)?(?:trong|gieo)\b/;
const PLANTS = /(?<!\p{L})(?:trồng|gieo)(?!\p{L})/iu;
const HAS_GARDEN =
  /\b(?:co|dang co)\s+(?:\S+\s+){0,3}(?:vuon|manh dat|khu dat|dat trong)\b/;

/** "muốn trồng rau cải", "ngày mai trồng cải": work ahead, nothing is planted. */
export function isPlantingPlan(text: string, now: Date = new Date()): boolean {
  if (hasQuestionCue(text)) return false;
  const plain = !/[^ -~\s]/.test(text);
  if (
    WANTS_TO_PLANT.test(text.normalize('NFC')) ||
    (plain && WANTS_TO_PLANT_PLAIN.test(normalizeText(text)))
  ) {
    return true;
  }
  if (!PLANTS.test(text.normalize('NFC')) || hasCompletedActionCue(text)) {
    return false;
  }
  const today = toVietnamDateString(now);
  const day = parseVietnameseDate(text, today);
  return day !== null && day > today;
}

/** "Tôi có một mảnh vườn khoảng 100 m²": the garden itself is being declared. */
export function declaresGarden(text: string): boolean {
  return !hasQuestionCue(text) && HAS_GARDEN.test(normalizeText(text));
}

/** The day ahead a sentence names, or null; past days are not a plan. */
export function plannedStartFromText(
  text: string,
  now: Date = new Date(),
): string | null {
  const today = toVietnamDateString(now);
  const day = parseVietnameseDate(text, today);
  return day !== null && day >= today ? day : null;
}
