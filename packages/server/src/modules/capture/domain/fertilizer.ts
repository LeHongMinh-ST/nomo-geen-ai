import { normalizeText } from '../../../shared/text/text.util.js';

/** Said after "phân"; longer names first so "đạm" does not hide "đạm cá". */
const KINDS =
  'chuồng|trâu|bò|gà|heo|lợn|dê|cút|vịt|tằm|dơi|trùn quế|trùn|giun|xanh|rác|ủ|hữu cơ|vi sinh|sinh học|vô cơ|hóa học|hoá học|tổng hợp|bón lá|đậu tương|đầu trâu|lâm thao|bình điền|con cò|việt nhật|phú mỹ|cà mau|npk|dap|urê|ure|kali|đạm|lân'.split(
    '|',
  );
/** Clear without the word "phân" before them. */
const ALONE = ['npk', 'dap', 'urê', 'ure', 'kali', 'đạm', 'lân', 'vôi'];
/** Anything mixed with a drug needs the approved catalogue. */
const DRUG = /\b(?:thuoc|khang sinh|vac ?xin|vaccine)\b/;

function find(said: string, names: string[], before = ''): string | undefined {
  return names.find((name) =>
    new RegExp(`(?<!\\p{L})${before}${name}(?!\\p{L})`, 'u').test(said),
  );
}

/**
 * The fertilizer a sentence names ("bón phân chuồng", "đạm"), or null. The
 * catalogue holds drugs only, so a fertilizer is kept in the farmer's own words
 * and no waiting time is claimed for it.
 */
export function fertilizerFromText(text: string): string | null {
  const said = text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  if (DRUG.test(normalizeText(said))) return null;
  // Typed without accents, "phan chuong" is clear but "lan" and "voi" are not.
  const plain = !/[^ -~]/.test(said);
  const kind = plain
    ? KINDS.find((name) => find(said, [normalizeText(name)], 'phan '))
    : find(said, KINDS, 'phân ');
  const named = kind ?? find(said, plain ? ALONE.slice(0, 5) : ALONE);
  if (!named) return null;
  if (named === 'vôi') return 'Vôi';
  return `Phân ${/^(?:npk|dap)$/.test(named) ? named.toUpperCase() : named}`;
}

/** A fertilizing record whose product is known by name only. */
export function isNamedFertilizer(payload: Record<string, unknown>): boolean {
  return (
    String(payload.eventType ?? '').toLowerCase() === 'fertilizing' &&
    !payload.productKey &&
    typeof payload.productText === 'string' &&
    fertilizerFromText(payload.productText) !== null
  );
}
