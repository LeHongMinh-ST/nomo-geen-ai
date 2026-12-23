import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import { householdGoalLabel } from '../../../../shared/household/household-profile.js';
import { extractProfileSlots } from '../../../../shared/text/slot-extraction.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import type { FarmRecordsService } from '../../../farm-records/application/farm-records.service.js';
import { FARM_PROFILE_FIELDS } from '../../../farm-records/domain/farm-records.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import type { BuildContext } from './capture-build-context.js';
import { slotEvidence, spokenArea } from './capture-draft-pure.js';

/** "trước đây có bón phân chuồng, chưa dùng thuốc gì", in the farmer's words. */
function pastInputsFromText(text: string): string | undefined {
  const told = text
    .split(/[,.;\n]+/)
    .map((part) => part.trim())
    .filter((part) => {
      const plain = normalizeText(part);
      return (
        /\b(?:phan|thuoc|bon|hoa chat)\b/.test(plain) &&
        /\b(?:truoc(?:\s+(?:day|gio|kia))?(?:\s+(?:co|da|tung))?|chua|tung)\b/.test(
          plain,
        )
      );
    });
  return told.length > 0 ? told.join(', ').slice(0, 300) : undefined;
}

export async function buildFarmProfileDrafts(
  ctx: BuildContext,
  deps: {
    records: Pick<FarmRecordsService, 'findProfileFarm'>;
    areaRegion?: string;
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
    status: FieldProvenance['status'] = 'auto',
  ) => {
    const evidence = slotEvidence(ctx.item, evidencePath);
    fields[path] = value;
    provenance.push({
      path,
      value,
      source: ctx.source,
      status,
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
    if (trimmed) {
      addField(
        field,
        field === 'purpose' ? householdGoalLabel(trimmed) : trimmed,
      );
    }
  }
  if (!fields.baselineInputNote) {
    const told = pastInputsFromText(ctx.text);
    if (told) addField('baselineInputNote', told);
  }
  const area = spokenArea(ctx.item, ctx.text, deps.areaRegion);
  if (area) {
    addField(
      'areaM2',
      area.value,
      'areaM2',
      area.quote,
      area.approx ? 'approx' : 'auto',
    );
    // The quote with the unit ("2 sào") is what the card shows next to m².
    const entry = provenance.find((item) => item.path === 'areaM2');
    if (entry) entry.rawValue = area.quote;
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
