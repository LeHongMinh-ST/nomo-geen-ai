import { normalizeText } from './text.util.js';

export interface CareUnitTextMatchable {
  speciesLabel: string;
  site: { name: string };
}

function uniqueUnit<T>(units: T[]): T | null {
  const unique = new Set(units);
  return unique.size === 1 ? ([...unique][0] ?? null) : null;
}

/**
 * Length of a phrase occurrence that is not a prefix of a longer numeric
 * continuation and is not glued to a following hyphen. This keeps site/option
 * names such as "Luống Hộ A" from matching inside "Luống Hộ A 2" or "A 20".
 */
function phraseMatchLength(normalized: string, phrase: string): number | null {
  if (!phrase) return null;
  if (normalized === phrase) return phrase.length;
  const padded = ` ${normalized} `;
  const needle = ` ${phrase} `;
  let from = 0;
  while (true) {
    const index = padded.indexOf(needle, from);
    if (index < 0) return null;
    const remainder = padded.slice(index + needle.length);
    const nextToken = remainder.trimStart().split(' ')[0] ?? '';
    if (!nextToken || (!nextToken.startsWith('-') && !/^\d/.test(nextToken))) {
      return phrase.length;
    }
    from = index + 1;
  }
}

/**
 * "tưới rau cải" names the group; "tưới cải xanh" names one kind, which must
 * not land on a "Cải ngọt" bed.
 */
const LEAFY_GROUP_ONLY =
  /(?<!\p{L})cải(?!\p{L})(?!\s+(?:bắp|chíp|xanh|ngọt|bẹ|thìa|thảo|cúc|xoong|làn|ngồng|canh|mơ|mèo|trắng|đỏ|cầu vồng|kale|tạo|thiện|tiến)(?!\p{L}))/u;

function lower(text: string): string {
  return text.normalize('NFC').toLowerCase();
}

/**
 * Resolves a unit from user text/option label:
 * 1. exact optionLabel -> exact site -> exact species label;
 * 2. otherwise the longest phrase match wins, only if it identifies a unique
 *    unit (otherwise callers keep clarifying or use an explicit chip unit id).
 */
export function matchCareUnitByText<T extends CareUnitTextMatchable>(
  units: T[],
  text: string,
): T | null {
  const normalized = normalizeText(text)
    .replace(/[.,!?;:]+(?=\s|$)/g, '')
    .trim();
  if (!normalized || units.length === 0) return null;
  const keyed = units.map((unit) => ({
    unit,
    label: normalizeText(unit.speciesLabel),
    site: normalizeText(unit.site.name),
    optionLabel: normalizeText(`${unit.speciesLabel} - ${unit.site.name}`),
  }));

  const exactOption = keyed.filter((item) => normalized === item.optionLabel);
  if (exactOption.length > 0) {
    return uniqueUnit(exactOption.map((item) => item.unit));
  }
  const exactSite = keyed.filter((item) => normalized === item.site);
  if (exactSite.length > 0) {
    return uniqueUnit(exactSite.map((item) => item.unit));
  }
  const exactLabel = keyed.filter((item) => normalized === item.label);
  if (exactLabel.length > 0) {
    return uniqueUnit(exactLabel.map((item) => item.unit));
  }

  const bestByUnit = new Map<T, number>();
  const consider = (unit: T, phrase: string) => {
    const length = phraseMatchLength(normalized, phrase);
    if (length === null) return;
    if (length > (bestByUnit.get(unit) ?? 0)) {
      bestByUnit.set(unit, length);
    }
  };
  for (const item of keyed) {
    consider(item.unit, item.optionLabel);
    consider(item.unit, item.site);
    consider(item.unit, item.label);
  }
  if (bestByUnit.size === 0) {
    if (!LEAFY_GROUP_ONLY.test(lower(text))) return null;
    return uniqueUnit(
      units.filter((unit) => /^(?:rau )?cải /u.test(lower(unit.speciesLabel))),
    );
  }
  const maxLength = Math.max(...bestByUnit.values());
  const bestUnits = [...bestByUnit.entries()]
    .filter(([, length]) => length === maxLength)
    .map(([unit]) => unit);
  return uniqueUnit(bestUnits);
}
