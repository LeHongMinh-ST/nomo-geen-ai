import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import {
  parseAreaFromText,
  parseCountFromText,
} from '../../../shared/text/slot-extraction.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import type { ExtractedIntent } from '../../ai-gateway/domain/ai.ports.js';
import type { SpeciesCandidate } from '../../knowledge/application/reference-catalog.service.js';
import {
  invalidateCropDependents,
  SITE_TYPE_LABEL,
  setProfileDraftField,
  siteDraftForUnit,
  speciesCatalogStatus,
} from './capture-support.js';

export function slotEvidence(
  item: ExtractedIntent,
  path: string,
): { confidence?: number; rawValue?: unknown } {
  const entry = item.slotProvenance?.[path];
  if (!entry) return {};
  return { confidence: entry.confidence, rawValue: entry.rawQuote };
}

export function applySpeciesToDrafts(
  drafts: CaptureDraftInput[],
  species: SpeciesCandidate,
  source: 'user_voice' | 'user_text' | 'user_chip',
  rawQuote?: string,
): boolean {
  const units = drafts.filter(
    (draft) => draft.entityType === 'PRODUCTION_UNIT',
  );
  const unitDraft =
    units.find((draft) => {
      const hasLabel =
        typeof draft.payload.speciesLabel === 'string' &&
        draft.payload.speciesLabel.trim().length > 0;
      const hasId =
        typeof draft.payload.speciesId === 'string' &&
        draft.payload.speciesId.trim().length > 0;
      return (
        !hasLabel || (draft.payload.catalogStatus !== 'UNVERIFIED' && !hasId)
      );
    }) ?? units[0];
  if (!unitDraft) return false;
  const previousId = unitDraft.payload.speciesId;
  const previousLabel = unitDraft.payload.speciesLabel;
  const changed =
    previousId !== species.speciesId || previousLabel !== species.name;
  unitDraft.payload.speciesId = species.speciesId;
  unitDraft.payload.speciesLabel = species.name;
  unitDraft.payload.catalogStatus = speciesCatalogStatus(true);
  if (changed) {
    invalidateCropDependents(drafts, unitDraft, 'species');
  }
  const rawValue = rawQuote?.trim() || species.name;
  setProfileDraftField(
    unitDraft,
    'speciesId',
    species.speciesId,
    source,
    'confirmed',
    {
      confidence: 1,
      rawValue,
    },
  );
  setProfileDraftField(
    unitDraft,
    'speciesLabel',
    species.name,
    source,
    'confirmed',
    {
      confidence: 1,
      rawValue,
    },
  );
  setProfileDraftField(
    unitDraft,
    'catalogStatus',
    speciesCatalogStatus(true),
    source,
    'confirmed',
    { confidence: 1, rawValue },
  );
  const siteDraft = siteDraftForUnit(drafts, unitDraft);
  if (siteDraft && typeof siteDraft.payload.siteType === 'string') {
    const name = `${SITE_TYPE_LABEL[siteDraft.payload.siteType] ?? 'Luống'} ${species.name}`;
    siteDraft.payload.name = name;
    const existing = siteDraft.fieldProvenance.find(
      (entry) => entry.path === 'name',
    );
    if (existing) existing.value = name;
    else {
      siteDraft.fieldProvenance.push({
        path: 'name',
        value: name,
        source: 'default',
        status: 'auto',
        confidence: 1,
        rawValue: name,
      });
    }
  }
  return true;
}

export function applyScaleToDrafts(
  drafts: CaptureDraftInput[],
  rawText: string,
  source: 'user_voice' | 'user_text' | 'user_chip',
  rawQuote?: string,
): boolean {
  const normalized = normalizeText(rawText);
  const approx =
    /(?:~|≈|khoang|chung|tam)\b/.test(normalized) || /~|≈/.test(rawText);
  const area = parseAreaFromText(rawText);
  if (area) {
    const areaM2 = area.value;
    const siteDraft = drafts.find((draft) => draft.entityType === 'SITE');
    const target =
      siteDraft ??
      drafts.find((draft) => draft.entityType === 'PRODUCTION_UNIT');
    if (!target) return false;
    if (target.payload.areaM2 === areaM2) return false;
    invalidateCropDependents(drafts, target, 'scale');
    setProfileDraftField(
      target,
      'areaM2',
      areaM2,
      source,
      approx ? 'approx' : 'confirmed',
      { confidence: 1, rawValue: rawQuote ?? rawText },
    );
    return true;
  }
  const count = parseCountFromText(rawText);
  if (count) {
    const stockCount = count.value;
    const unitDraft = drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    if (!unitDraft) return false;
    if (unitDraft.payload.stockCount === stockCount) return false;
    invalidateCropDependents(drafts, unitDraft, 'scale');
    setProfileDraftField(
      unitDraft,
      'stockCount',
      stockCount,
      source,
      approx ? 'approx' : 'confirmed',
      { confidence: 1, rawValue: rawQuote ?? rawText },
    );
    return true;
  }
  return false;
}

export function applyStartDateFromReply(
  drafts: CaptureDraftInput[],
  rawText: string,
  source: 'user_voice' | 'user_text' | 'user_chip',
): boolean {
  const normalized = normalizeText(rawText);
  let offsetDays: number | null = null;
  if (/\bhom nay\b|\btoday\b/.test(normalized)) offsetDays = 0;
  else if (/\bhom qua\b|\byesterday\b/.test(normalized)) offsetDays = -1;
  else if (/\b(tuan truoc|last week)\b/.test(normalized)) offsetDays = -7;
  if (offsetDays === null) return false;
  const unitDraft = drafts.find(
    (draft) => draft.entityType === 'PRODUCTION_UNIT',
  );
  if (!unitDraft) return false;
  const date = new Date(
    Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  if (unitDraft.payload.startDate === date) return false;
  setProfileDraftField(unitDraft, 'startDate', date, source, 'confirmed', {
    confidence: 1,
    rawValue: rawText.trim(),
  });
  return true;
}

/** "Luống Cải xanh" follows the site type until the user names the site. */
export function renameAutoNamedSite(
  drafts: CaptureDraftInput[],
  site: CaptureDraftInput,
): void {
  const name = site.fieldProvenance.find((entry) => entry.path === 'name');
  if (name?.source !== 'default') return;
  const label = SITE_TYPE_LABEL[String(site.payload.siteType)];
  const unit = drafts.find(
    (draft) =>
      draft.entityType === 'PRODUCTION_UNIT' &&
      draft.payload.siteRef === site.payload.localRef,
  );
  if (!label || typeof unit?.payload.speciesLabel !== 'string') return;
  site.payload.name = `${label} ${unit.payload.speciesLabel}`;
  name.value = site.payload.name;
}
