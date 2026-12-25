import type { ExtractedIntent } from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import {
  extractProfileSlots,
  parseAreaFromText,
  parseCountFromText,
  parsePlantCountFromText,
  saidApprox,
  usesRegionalAreaUnit,
} from '../../../../shared/text/slot-extraction.js';
import { toVietnamDateString } from '../../../../shared/time/vietnam-time.js';
import type { SpeciesCandidate } from '../../../knowledge/application/reference-catalog.service.js';
import {
  plannedStartFromText,
  reportsPlanted,
} from '../../domain/planned-crop.js';
import {
  inferOutputTypeFromDomain,
  invalidateCropDependents,
  parseAppliedAtFromText,
  pastDateFromText,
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

export interface SpokenArea {
  value: number;
  quote: string;
  approx: boolean;
}

/**
 * The model reads the number; the size of a sào comes from the farm's region,
 * never from the model.
 */
export function spokenArea(
  item: ExtractedIntent,
  text: string,
  regionHint?: string,
): SpokenArea | null {
  const slot = item.slots?.areaM2;
  const evidence = item.slotProvenance?.areaM2?.rawQuote;
  const quote =
    typeof evidence === 'string' && evidence
      ? evidence
      : item.rawQuote?.trim() || text;
  const { slots, quotes } = extractProfileSlots(quote, regionHint);
  const parsed =
    typeof slots.areaM2 === 'number' && quotes.areaM2
      ? { value: slots.areaM2, quote: quotes.areaM2 }
      : null;
  const slotValue =
    typeof slot === 'number' && Number.isFinite(slot) && slot > 0
      ? slot
      : undefined;
  if (
    parsed &&
    (slotValue === undefined ||
      slotValue === parsed.value ||
      usesRegionalAreaUnit(parsed.quote))
  ) {
    return { ...parsed, approx: saidApprox(text, parsed.quote) };
  }
  return slotValue === undefined
    ? null
    : { value: slotValue, quote, approx: saidApprox(text, quote) };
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
  regionHint?: string,
): boolean {
  let changed = false;
  const area = parseAreaFromText(rawText, regionHint);
  const target =
    drafts.find((draft) => draft.entityType === 'SITE') ??
    drafts.find((draft) => draft.entityType === 'PRODUCTION_UNIT') ??
    drafts.find((draft) => draft.entityType === 'FARM_PROFILE');
  if (area && target && target.payload.areaM2 !== area.value) {
    const areaM2 = area.value;
    // A first area adds to "100 cây"; only a changed one makes it stale.
    if (target.payload.areaM2 !== undefined) {
      invalidateCropDependents(drafts, target, 'scale');
    }
    setProfileDraftField(
      target,
      'areaM2',
      areaM2,
      source,
      saidApprox(rawText, area.quote) ? 'approx' : 'confirmed',
      { confidence: 1, rawValue: rawQuote ?? rawText },
    );
    changed = true;
  }
  const plants = parsePlantCountFromText(rawText);
  const planted = drafts.find(
    (draft) =>
      draft.entityType === 'PRODUCTION_UNIT' &&
      typeof draft.payload.plantCount === 'number',
  );
  if (plants && planted) {
    if (planted.payload.plantCount === plants.value) return changed;
    setProfileDraftField(
      planted,
      'plantCount',
      plants.value,
      source,
      saidApprox(rawText, plants.quote) ? 'approx' : 'confirmed',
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
    if (!unitDraft) return changed;
    if (unitDraft.payload.stockCount === stockCount) return changed;
    invalidateCropDependents(drafts, unitDraft, 'scale');
    setProfileDraftField(
      unitDraft,
      'stockCount',
      stockCount,
      source,
      saidApprox(rawText, count.quote) ? 'approx' : 'confirmed',
      { confidence: 1, rawValue: rawQuote ?? rawText },
    );
    return true;
  }
  return changed;
}

export function applyStartDateFromReply(
  drafts: CaptureDraftInput[],
  rawText: string,
  source: 'user_voice' | 'user_text' | 'user_chip',
): boolean {
  const unitDraft = drafts.find(
    (draft) => draft.entityType === 'PRODUCTION_UNIT',
  );
  if (!unitDraft) return false;
  // The chips send "today", "yesterday" and "last week".
  const date = pastDateFromText(
    rawText
      .replace(/\btoday\b/i, 'hôm nay')
      .replace(/\byesterday\b/i, 'hôm qua')
      .replace(/\blast week\b/i, 'tuần trước'),
    new Date(),
  );
  if (!date) return false;
  if (unitDraft.payload.startDate === date) return false;
  setProfileDraftField(unitDraft, 'startDate', date, source, 'confirmed', {
    confidence: 1,
    rawValue: rawText.trim(),
  });
  return true;
}

/**
 * Puts recorded work on another bed, herd or pond. What was true only of the
 * old place goes with it: the produce type decides the waiting time, and the
 * linked task belongs to the old plan.
 */
export function moveToUnit(
  draft: CaptureDraftInput,
  unit: { id: string; siteId: string; domain?: string },
  source: FieldProvenance['source'],
): void {
  const { payload } = draft;
  const moved =
    typeof payload.unitId === 'string' && payload.unitId !== unit.id;
  setProfileDraftField(draft, 'unitId', unit.id, source, 'confirmed');
  setProfileDraftField(draft, 'siteId', unit.siteId, source, 'confirmed');
  if (moved) {
    for (const key of [
      'careTaskId',
      'careTaskIds',
      'careTaskLabel',
      'careTaskChoice',
      'careTaskOptions',
    ]) {
      delete payload[key];
    }
  }
  if (
    payload.intent !== 'record_input_application' ||
    (payload.outputType && !moved)
  ) {
    return;
  }
  const outputType = inferOutputTypeFromDomain(unit.domain);
  if (outputType) {
    setProfileDraftField(draft, 'outputType', outputType, 'context', 'auto');
  } else {
    // Meat, eggs or milk: only the user knows, so it is asked again.
    delete payload.outputType;
    draft.fieldProvenance = draft.fieldProvenance.filter(
      (entry) => entry.path !== 'outputType',
    );
  }
}

/** "Không phải hôm nay, hôm qua": when the recorded work really happened. */
export function applyDateCorrection(
  drafts: CaptureDraftInput[],
  text: string,
  source: 'user_voice' | 'user_text' | 'user_chip',
): boolean {
  const planned = drafts.filter((draft) => draft.payload.planned === true);
  const day = planned.length > 0 ? plannedStartFromText(text) : null;
  if (day) {
    // "Ngày mai trồng rau cải" - "không phải, tuần sau".
    for (const draft of planned) delete draft.payload.startDate;
    return applyPlannedStart(drafts, day, source, text);
  }
  if (applyStartDateFromReply(drafts, text, source)) return true;
  if (drafts.some((draft) => draft.entityType === 'PRODUCTION_UNIT')) {
    return false;
  }
  const event = drafts.find((draft) => draft.entityType === 'EVENT_LOG');
  const said = event && parseAppliedAtFromText(text, new Date());
  if (!event || !said) return false;
  const values: Record<string, unknown> = {
    occurredAt: said.at.toISOString(),
    timePrecision: said.timePrecision,
    ...(event.payload.intent === 'record_input_application'
      ? { appliedAt: said.value }
      : {}),
  };
  for (const [path, value] of Object.entries(values)) {
    setProfileDraftField(event, path, value, source, 'confirmed', {
      confidence: 1,
      rawValue: text,
    });
  }
  return true;
}

/** One answer sets the day for every planned crop that has none yet. */
export function applyPlannedStart(
  drafts: CaptureDraftInput[],
  day: string | null,
  source: FieldProvenance['source'],
  rawText: string,
): boolean {
  const waiting = drafts.filter(
    (draft) => draft.payload.planned === true && !draft.payload.startDate,
  );
  if (!day || waiting.length === 0) return false;
  for (const draft of waiting) {
    setProfileDraftField(draft, 'startDate', day, source, 'confirmed', {
      rawValue: rawText.trim(),
    });
  }
  return true;
}

/** The diary entry of a crop or herd that has started. */
export function plantingEvent(input: {
  domain: unknown;
  siteRef: unknown;
  unitRef: unknown;
  note: string;
  source: FieldProvenance['source'];
}): CaptureDraftInput {
  const { domain, siteRef, unitRef, note, source } = input;
  const now = new Date().toISOString();
  return {
    operation: 'CREATE',
    entityType: 'EVENT_LOG',
    payload: {
      intent: 'create_crop_planting',
      domain,
      eventType: domain === 'CROP' ? 'planting' : 'observation',
      siteRef,
      unitRef,
      occurredAt: now,
      note,
      body: { note },
    },
    fieldProvenance: [
      { path: 'occurredAt', value: now, source: 'default', status: 'auto' },
      { path: 'note', value: note, source, status: 'auto' },
    ],
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
}

/**
 * "Bạn dự kiến trồng khi nào?" - "Hôm qua": it was not a plan after all. A
 * garden still being declared keeps its own start day.
 */
export function markPlanted(
  drafts: CaptureDraftInput[],
  text: string,
  source: 'user_voice' | 'user_text' | 'user_chip',
): boolean {
  const waiting = drafts.filter(
    (draft) => draft.payload.planned === true && !draft.payload.startDate,
  );
  if (
    waiting.length === 0 ||
    drafts.some((draft) => draft.entityType === 'FARM_PROFILE')
  ) {
    return false;
  }
  const now = new Date();
  const day =
    pastDateFromText(text, now) ??
    (/(?<!\p{L})(?:trồng|gieo|nuôi|thả|xong)\s+rồi(?!\p{L})/iu.test(
      text.normalize('NFC'),
    ) || reportsPlanted(text, now)
      ? toVietnamDateString(now)
      : null);
  if (!day) return false;
  for (const unit of waiting) {
    delete unit.payload.planned;
    setProfileDraftField(unit, 'startDate', day, source, 'confirmed', {
      rawValue: text.trim(),
    });
    drafts.push(
      plantingEvent({
        domain: unit.payload.domain,
        siteRef: unit.payload.siteRef,
        unitRef: unit.payload.localRef,
        note: text.trim(),
        source,
      }),
    );
  }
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
