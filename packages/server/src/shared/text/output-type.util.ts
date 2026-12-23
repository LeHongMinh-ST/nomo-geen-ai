import type { OutputType, ProductionDomain } from '@prisma/client';
import { normalizeText } from './text.util.js';

/**
 * Infer harvest output type from free text. Distinguishes Vietnamese "cá"
 * (fish) from "cà" (eggplant/tomato/carrot etc.) before falling back to
 * de-accented keywords. The domain wins when known: "thu hoạch đàn gà" is not
 * produce, and a wrong type would hide the waiting time of the meat.
 */
export function inferOutputTypeFromText(
  rawText: string,
  domain?: ProductionDomain | string,
): OutputType | undefined {
  if (domain === 'CROP') return 'PRODUCE';
  if (domain === 'AQUA') return 'AQUA';
  const animal = domain === 'LIVESTOCK';
  const rawLower = rawText.toLowerCase();
  const normalized = normalizeText(rawText);
  if (
    !animal &&
    (/(^|[^\p{L}])cà([^\p{L}]|$)/u.test(rawLower) ||
      /\b(ca chua|ca rot|ca tim|ca phao|ca xanh|ca bat|ca dia|ca ghep)\b/.test(
        normalized,
      ))
  ) {
    return 'PRODUCE';
  }
  if (
    !animal &&
    (/(^|[^\p{L}])cá([^\p{L}]|$)/u.test(rawLower) ||
      /\b(nuoi ca|ao ca|ao nuoi|ca nuoc ngot|ca bien|thuy san|thuy canh)\b/.test(
        normalized,
      ) ||
      /\bao\b/.test(normalized))
  ) {
    return 'AQUA';
  }
  if (/\b(trung|ga de)\b/.test(normalized)) return 'EGG';
  if (/\b(sua)\b/.test(normalized)) return 'MILK';
  if (/\b(thit|xuat chuong)\b/.test(normalized)) return 'MEAT';
  if (
    !animal &&
    /\b(rau|qua|thu hoach|an duoc|cay trong|trong trot)\b/.test(normalized)
  ) {
    return 'PRODUCE';
  }
  return undefined;
}
