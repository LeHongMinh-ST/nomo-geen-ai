import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import { extractProfileSlots } from '../../../shared/text/slot-extraction.js';
import type { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import { FARM_PROFILE_FIELDS } from '../../farm-records/domain/farm-records.js';
import { refreshMissingRequired } from '../domain/capture-flow.js';
import { slotEvidence } from './capture-draft-pure.js';
import type { BuildContext } from './capture-support.js';

export async function buildFarmProfileDrafts(
  ctx: BuildContext,
  deps: {
    records: Pick<FarmRecordsService, 'findProfileFarm'>;
    resolveLocation: (
      text: string,
    ) => Promise<{ provinceCode: string; communeCode: string } | null>;
  },
): Promise<CaptureDraftInput[]> {
  const slots = ctx.item.slots ?? {};
  const fields: Record<string, unknown> = {};
  const provenance: FieldProvenance[] = [];
  const addField = (
    path: string,
    value: unknown,
    evidencePath = path,
    rawFallback: unknown = ctx.text,
  ) => {
    const evidence = slotEvidence(ctx.item, evidencePath);
    fields[path] = value;
    provenance.push({
      path,
      value,
      source: ctx.source,
      status: 'auto',
      confidence: evidence.confidence ?? ctx.confidence,
      rawValue: evidence.rawValue ?? rawFallback,
    });
  };
  const textFields = extractProfileSlots(ctx.text).slots;
  const stringFields = [
    'displayName',
    'purpose',
    'soilType',
    'soilNotes',
    'baselineInputNote',
    'waterSource',
  ] as const;
  for (const field of stringFields) {
    const slotValue = slots[field];
    const textValue = textFields[field];
    const raw =
      typeof slotValue === 'string'
        ? slotValue
        : typeof textValue === 'string'
          ? textValue
          : undefined;
    const trimmed = raw?.trim();
    if (trimmed) addField(field, trimmed);
  }
  const areaCandidate =
    typeof slots.areaM2 === 'number'
      ? slots.areaM2
      : typeof textFields.areaM2 === 'number'
        ? textFields.areaM2
        : undefined;
  if (
    typeof areaCandidate === 'number' &&
    Number.isFinite(areaCandidate) &&
    areaCandidate > 0
  ) {
    addField('areaM2', areaCandidate);
  }
  const expectedStartRaw =
    typeof slots.expectedStartAt === 'string'
      ? slots.expectedStartAt
      : typeof textFields.expectedStartAt === 'string'
        ? textFields.expectedStartAt
        : undefined;
  if (expectedStartRaw) {
    const parsed = new Date(expectedStartRaw);
    if (!Number.isNaN(parsed.getTime())) {
      addField('expectedStartAt', parsed.toISOString());
    }
  }
  const slotProvince =
    typeof slots.provinceCode === 'string' ? slots.provinceCode.trim() : '';
  const slotCommune =
    typeof slots.communeCode === 'string' ? slots.communeCode.trim() : '';
  if (slotProvince && slotCommune) {
    addField('provinceCode', slotProvince.toUpperCase());
    addField('communeCode', slotCommune.toUpperCase());
  } else {
    const resolved = await deps.resolveLocation(ctx.text);
    if (resolved) {
      addField('provinceCode', resolved.provinceCode, 'provinceText');
      addField('communeCode', resolved.communeCode, 'communeText');
    }
  }
  const profilePayload = Object.fromEntries(
    Object.entries(fields).filter(([key]) =>
      (FARM_PROFILE_FIELDS as readonly string[]).includes(key),
    ),
  );
  const farm = await deps.records.findProfileFarm(
    ctx.householdId,
    typeof ctx.sessionContext.farmId === 'string'
      ? ctx.sessionContext.farmId
      : undefined,
  );
  // A declare for a household that already owns a profile updates that farm
  // instead of creating a hidden second farm.
  if (ctx.intent === 'declare_farm_profile' && !farm) {
    const draft: CaptureDraftInput = {
      operation: 'CREATE',
      entityType: 'FARM_PROFILE',
      payload: { intent: 'declare_farm_profile', ...profilePayload },
      fieldProvenance: provenance,
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    refreshMissingRequired([draft]);
    return [draft];
  }
  const draft: CaptureDraftInput = {
    operation: 'UPDATE',
    entityType: 'FARM_PROFILE',
    ...(farm ? { targetId: farm.id, baseVersion: farm.profileVersion } : {}),
    payload: { intent: 'update_farm_profile', ...profilePayload },
    fieldProvenance: provenance,
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
  refreshMissingRequired([draft]);
  return [draft];
}
