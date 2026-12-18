import {
  normalizedIncludesPhrase,
  normalizeText,
} from '../../../shared/utils/text.util.js';

export interface CareUnitTextMatchable {
  speciesLabel: string;
  site: { name: string };
}

/**
 * Resolves a unit from user text/option label with strict precedence:
 * full "species - site" option, both species+site, unique site, unique
 * species label, then partial phrase. Ambiguous tiers return null so callers
 * can keep clarifying or use an explicit chip unit id instead of guessing.
 */
export function matchCareUnitByText<T extends CareUnitTextMatchable>(
  units: T[],
  text: string,
): T | null {
  const normalized = normalizeText(text);
  if (!normalized || units.length === 0) return null;
  const keyed = units.map((unit) => ({
    unit,
    label: normalizeText(unit.speciesLabel),
    site: normalizeText(unit.site.name),
    optionLabel: normalizeText(`${unit.speciesLabel} - ${unit.site.name}`),
  }));
  const fullOption = keyed.filter((item) =>
    normalizedIncludesPhrase(normalized, item.optionLabel),
  );
  if (fullOption.length === 1) return fullOption[0]?.unit ?? null;
  if (fullOption.length > 1) return null;

  const labelAndSite = keyed.filter(
    (item) =>
      normalizedIncludesPhrase(normalized, item.label) &&
      normalizedIncludesPhrase(normalized, item.site),
  );
  if (labelAndSite.length === 1) return labelAndSite[0]?.unit ?? null;
  if (labelAndSite.length > 1) return null;

  const bySite = keyed.filter((item) =>
    normalizedIncludesPhrase(normalized, item.site),
  );
  if (bySite.length === 1) return bySite[0]?.unit ?? null;
  if (bySite.length > 1) return null;

  const byLabel = keyed.filter((item) =>
    normalizedIncludesPhrase(normalized, item.label),
  );
  if (byLabel.length === 1) return byLabel[0]?.unit ?? null;
  if (byLabel.length > 1) return null;

  const partial = keyed.filter(
    (item) =>
      normalizedIncludesPhrase(item.label, normalized) ||
      normalizedIncludesPhrase(item.site, normalized),
  );
  return partial.length === 1 ? (partial[0]?.unit ?? null) : null;
}
