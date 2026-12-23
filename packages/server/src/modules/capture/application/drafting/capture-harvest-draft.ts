import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import {
  parseHarvestAmount,
  parseHarvestPurpose,
  parseHarvestQuality,
  saidHarvestFinished,
} from '../../../../shared/text/harvest-text.js';
import { inferOutputTypeFromText } from '../../../../shared/text/output-type.util.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../../shared/text/unit-match.js';
import { normalizeHarvest } from '../../../farm-records/domain/harvest.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import type {
  BuildContext,
  CaptureUnitContext,
} from './capture-build-context.js';
import {
  inferOutputTypeFromDomain,
  parseAppliedAtFromText,
  pastDateFromText,
  setProfileDraftField,
} from './capture-support.js';

type Source = FieldProvenance['source'];

export function isHarvestDraft(draft: CaptureDraftInput): boolean {
  return draft.payload.intent === 'record_harvest';
}

export function buildHarvestDraft(ctx: BuildContext): CaptureDraftInput[] {
  const said = ctx.item.rawQuote?.trim() || ctx.text;
  const active = ctx.units.filter((unit) => unit.status === 'ACTIVE');
  const explicitUnitId =
    typeof ctx.item.unitId === 'string' && ctx.item.unitId.trim()
      ? ctx.item.unitId.trim()
      : undefined;
  const unit =
    (explicitUnitId
      ? ctx.units.find((item) => item.id === explicitUnitId)
      : undefined) ??
    ctx.units.find((item) => item.id === ctx.sessionContext.unitId) ??
    // The words about this harvest first: "5 kg cải và 3 kg ớt" is two of them.
    matchCareUnitByText(active, said) ??
    matchCareUnitByText(active, ctx.text) ??
    matchCareUnitByText(ctx.units, said);
  const now = new Date();
  const applied = parseAppliedAtFromText(said, now);
  const pastDay = applied ? null : pastDateFromText(said, now);
  const occurredAt = applied
    ? applied.at
    : pastDay
      ? new Date(`${pastDay}T00:00:00+07:00`)
      : now;
  const timePrecision = applied?.timePrecision ?? (pastDay ? 'DAY' : 'EXACT');
  const draft: CaptureDraftInput = {
    operation: 'CREATE',
    entityType: 'EVENT_LOG',
    payload: {
      intent: 'record_harvest',
      eventType: 'harvest',
      occurredAt: occurredAt.toISOString(),
      timePrecision,
      note: said,
    },
    fieldProvenance: [
      {
        path: 'eventType',
        value: 'harvest',
        source: ctx.source,
        status: 'confirmed',
        confidence: ctx.confidence,
      },
      {
        path: 'occurredAt',
        value: occurredAt.toISOString(),
        source: applied || pastDay ? ctx.source : 'default',
        status: applied || pastDay ? 'confirmed' : 'auto',
      },
      { path: 'note', value: said, source: ctx.source, status: 'auto' },
    ],
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
  if (unit) setHarvestUnit(draft, unit, ctx.source);
  readHarvestFacts(draft, said, ctx.source);
  refreshMissingRequired([draft]);
  return [draft];
}

export function setHarvestUnit(
  draft: CaptureDraftInput,
  unit: CaptureUnitContext,
  source: Source,
): void {
  setProfileDraftField(draft, 'unitId', unit.id, source, 'confirmed', {});
  draft.payload.siteId = unit.siteId;
  const outputType =
    inferOutputTypeFromDomain(unit.domain) ??
    inferOutputTypeFromText(String(draft.payload.note ?? ''));
  if (outputType) draft.payload.outputType = outputType;
}

/** Fills only what the words say; returns whether anything was learned. */
function readHarvestFacts(
  draft: CaptureDraftInput,
  text: string,
  source: Source,
): boolean {
  const amount = parseHarvestAmount(text);
  const quality = parseHarvestQuality(text);
  const purpose = parseHarvestPurpose(text);
  const set = (path: string, value: unknown, approx = false) =>
    setProfileDraftField(
      draft,
      path,
      value,
      source,
      approx ? 'approx' : 'confirmed',
      { confidence: 1, rawValue: text },
    );
  if (amount) {
    set('quantity', amount.value, amount.approx);
    draft.payload.quantityUnit = amount.unit;
    if (amount.approx) draft.payload.quantityApprox = true;
    else delete draft.payload.quantityApprox;
    delete draft.payload.quantityUnknown;
  }
  if (quality) {
    set('quality', quality);
    delete draft.payload.qualityUnknown;
  }
  if (purpose) set('purpose', purpose);
  if (saidHarvestFinished(text)) set('finished', true);
  return Boolean(amount || quality || purpose);
}

const SKIP =
  /^(?:(?:minh|toi)\s+)?(?:bo qua|de sau|khong ro|khong biet|chua ro|chua can|khong can|khong nho|skip|unknown)\b/;
const QUALITY_VALUES = ['poor', 'temporary', 'fair', 'good', 'excellent'];

/**
 * Answers to the harvest questions. "Chưa cân" is a valid answer: the harvest
 * is still a fact, it is just stored without an amount.
 */
export function applyHarvestReply(
  drafts: CaptureDraftInput[],
  text: string,
  source: Source,
  units: CaptureUnitContext[],
): boolean {
  const draft = drafts.find(
    (item) => isHarvestDraft(item) && item.missingRequired.length > 0,
  );
  if (!draft) return false;
  const asked = draft.missingRequired[0];
  if (asked === 'target') {
    const unit =
      units.find((item) => item.id === text.trim()) ??
      matchCareUnitByText(units, text);
    if (!unit) return false;
    setHarvestUnit(draft, unit, source);
    return true;
  }
  if (asked === 'harvestQuality' && QUALITY_VALUES.includes(text.trim())) {
    setProfileDraftField(
      draft,
      'quality',
      text.trim(),
      source,
      'confirmed',
      {},
    );
    return true;
  }
  // "Chưa cân được, chất lượng khá" skips the amount but does tell the quality.
  const learned = readHarvestFacts(draft, text, source);
  const field = asked === 'harvestQuantity' ? 'quantity' : 'quality';
  if (
    draft.payload[field] === undefined &&
    (asked === 'harvestQuantity' || asked === 'harvestQuality') &&
    SKIP.test(normalizeText(text))
  ) {
    draft.payload[
      asked === 'harvestQuantity' ? 'quantityUnknown' : 'qualityUnknown'
    ] = true;
    return true;
  }
  return learned;
}

/** What the journal keeps; read from the final card, never from old wording. */
export function harvestEventBody(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...normalizeHarvest(payload),
    ...(typeof payload.note === 'string' ? { note: payload.note } : {}),
  };
}
