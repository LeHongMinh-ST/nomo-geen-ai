import type { OutputType } from '@prisma/client';
import { normalizeText } from './text.util.js';

/**
 * Infer harvest output type from free text. Distinguishes Vietnamese "cá"
 * (fish) from "cà" (eggplant/tomato/carrot etc.) before falling back to
 * de-accented keywords.
 */
export function inferOutputTypeFromText(
  rawText: string,
): OutputType | undefined {
  const rawLower = rawText.toLowerCase();
  const normalized = normalizeText(rawText);
  if (
    /(^|[^\p{L}])cà([^\p{L}]|$)/u.test(rawLower) ||
    /\b(ca chua|ca rot|ca tim|ca phao|ca xanh|ca bat|ca dia|ca ghep)\b/.test(
      normalized,
    )
  ) {
    return 'PRODUCE';
  }
  if (
    /(^|[^\p{L}])cá([^\p{L}]|$)/u.test(rawLower) ||
    /\b(nuoi ca|ao ca|ao nuoi|ca nuoc ngot|ca bien|thuy san|thuy canh)\b/.test(
      normalized,
    ) ||
    /\bao\b/.test(normalized)
  ) {
    return 'AQUA';
  }
  if (/\b(trung|ga de)\b/.test(normalized)) return 'EGG';
  if (/\b(sua)\b/.test(normalized)) return 'MILK';
  if (/\b(thit|xuat chuong)\b/.test(normalized)) return 'MEAT';
  if (/\b(rau|qua|thu hoach|an duoc|cay trong|trong trot)\b/.test(normalized)) {
    return 'PRODUCE';
  }
  return undefined;
}
