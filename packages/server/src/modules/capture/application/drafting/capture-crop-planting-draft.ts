import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import {
  parseCountFromText,
  parsePlantCountFromText,
  saidApprox,
  siteTypeFromText,
} from '../../../../shared/text/slot-extraction.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import { isValidDateString } from '../../../../shared/time/vietnam-time.js';
import type { ReferenceCatalogService } from '../../../knowledge/application/reference-catalog.service.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import { plannedStartFromText } from '../../domain/planned-crop.js';
import type { BuildContext } from './capture-build-context.js';
import { slotEvidence, spokenArea } from './capture-draft-pure.js';
import {
  pastDateFromText,
  SITE_TYPE_LABEL,
  speciesCatalogStatus,
} from './capture-support.js';

export async function buildCropPlantingDrafts(
  ctx: BuildContext,
  catalog: ReferenceCatalogService,
  areaRegion: string | undefined,
): Promise<CaptureDraftInput[]> {
  const slots = ctx.item.slots ?? {};
  const rawLabel =
    typeof slots.speciesLabel === 'string' ? slots.speciesLabel.trim() : '';
  const rawId =
    typeof slots.speciesId === 'string' ? slots.speciesId.trim() : '';
  const itemText = ctx.item.rawQuote?.trim() || ctx.text;
  const speciesMatches = await catalog.resolveSpeciesText(rawLabel || itemText);
  const planned = slots.planned === true;
  const catalogSpecies =
    speciesMatches.length === 1 && (planned || !speciesMatches[0].isGeneric)
      ? speciesMatches[0]
      : null;
  // "rau cải" chỉ là tên nhóm: để trống loài để hỏi lại, không lưu đại.
  // Cây mới dự định trồng thì chưa cần chọn giống, giữ đúng lời kể.
  const onlyGroupName =
    !planned && speciesMatches.length === 1 && speciesMatches[0].isGeneric;
  const speciesLabel = onlyGroupName ? '' : (catalogSpecies?.name ?? rawLabel);
  const speciesId = catalogSpecies?.speciesId ?? rawId;
  const catalogStatus = speciesCatalogStatus(Boolean(catalogSpecies));
  const rawDomain =
    typeof slots.domain === 'string' ? slots.domain.trim().toUpperCase() : '';
  const domainHint =
    rawDomain === 'CROP' || rawDomain === 'LIVESTOCK' || rawDomain === 'AQUA'
      ? rawDomain
      : undefined;
  const idDomain = speciesId.startsWith('LIVESTOCK_')
    ? 'LIVESTOCK'
    : speciesId.startsWith('AQUA_')
      ? 'AQUA'
      : speciesId.startsWith('CROP_')
        ? 'CROP'
        : undefined;
  const domain = catalogSpecies?.domain ?? domainHint ?? idDomain ?? 'CROP';
  const area = spokenArea(ctx.item, ctx.text, areaRegion);
  const areaM2 = area?.value;
  const plantCount =
    domain === 'CROP'
      ? (parsePlantCountFromText(itemText)?.value ??
        (Number.isInteger(slots.plantCount) && Number(slots.plantCount) > 0
          ? Number(slots.plantCount)
          : undefined))
      : undefined;
  const stockCountRaw = slots.stockCount ?? slots.headCount;
  const stockCount =
    // "2 chậu ớt" không phải 2 con.
    domain !== 'CROP' &&
    typeof stockCountRaw === 'number' &&
    Number.isInteger(stockCountRaw) &&
    stockCountRaw > 0
      ? stockCountRaw
      : undefined;
  // Người dùng nói rõ "luống/chậu/ruộng" thì không coi là mặc định.
  // LLM khi trả mã "CHAU", khi trả chữ "chậu", nên quy về một mã.
  const siteTypeSlot =
    typeof slots.siteType === 'string' ? slots.siteType.trim() : '';
  const siteTypeRaw = Object.hasOwn(SITE_TYPE_LABEL, siteTypeSlot.toUpperCase())
    ? siteTypeSlot.toUpperCase()
    : (siteTypeFromText(siteTypeSlot) ?? siteTypeFromText(itemText));
  const defaultSiteType =
    domain === 'LIVESTOCK' ? 'CHUONG' : domain === 'AQUA' ? 'AO' : 'LUONG';
  const siteType =
    typeof siteTypeRaw === 'string' ? siteTypeRaw : defaultSiteType;
  const now = new Date().toISOString();
  // The sentence decides the day; the model's date is only a fallback.
  const startDateSlot = planned
    ? (plannedStartFromText(ctx.text) ?? undefined)
    : (pastDateFromText(itemText, new Date()) ??
      (typeof slots.startDate === 'string' && isValidDateString(slots.startDate)
        ? slots.startDate
        : undefined));
  const startDate = startDateSlot
    ? new Date(`${startDateSlot}T00:00:00.000Z`).toISOString()
    : now;
  const siteName = `${SITE_TYPE_LABEL[siteType] ?? 'Luống'} ${speciesLabel || 'mới'}`;
  const refSuffix = uuidv7();
  const siteLocalRef = `site-${refSuffix}`;
  const unitLocalRef = `unit-${refSuffix}`;
  const siteTypeEvidence = slotEvidence(ctx.item, 'siteType');
  const startEvidence = slotEvidence(
    ctx.item,
    startDateSlot ? 'startDate' : 'rawText',
  );
  const speciesEvidence = slotEvidence(ctx.item, 'speciesLabel');
  const domainEvidence = slotEvidence(ctx.item, 'domain');
  const provenance: FieldProvenance[] = [
    {
      path: 'siteType',
      value: siteType,
      source: typeof siteTypeRaw === 'string' ? ctx.source : 'default',
      status: 'auto',
      ...(typeof siteTypeRaw === 'string'
        ? {
            confidence: siteTypeEvidence.confidence ?? ctx.confidence,
            rawValue: siteTypeEvidence.rawValue ?? itemText,
          }
        : {}),
    },
    { path: 'name', value: siteName, source: 'default', status: 'auto' },
    {
      path: 'startDate',
      value: startDate,
      source: startDateSlot ? ctx.source : 'default',
      status: 'auto',
      ...(startDateSlot
        ? {
            confidence: startEvidence.confidence ?? ctx.confidence,
            rawValue: startEvidence.rawValue ?? itemText,
          }
        : {}),
    },
    {
      path: 'occurredAt',
      value: now,
      source: 'default',
      status: 'auto',
    },
  ];
  if (planned && !startDateSlot) {
    // Nothing is planted yet, so "today" would be made up; ask instead.
    provenance.splice(
      provenance.findIndex((entry) => entry.path === 'startDate'),
      1,
    );
  }
  if (area) {
    provenance.push({
      path: 'areaM2',
      value: area.value,
      source: ctx.source,
      status: area.approx ? 'approx' : 'auto',
      confidence: slotEvidence(ctx.item, 'areaM2').confidence ?? ctx.confidence,
      rawValue: area.quote,
    });
  }
  const unitDetails: Record<string, string | number> = {};
  const addDetail = (path: string, value: string | number) => {
    const evidence = slotEvidence(ctx.item, path);
    unitDetails[path] = value;
    provenance.push({
      path,
      value,
      source: ctx.source,
      status: 'auto',
      confidence: evidence.confidence ?? ctx.confidence,
      rawValue: evidence.rawValue ?? itemText,
    });
  };
  if (plantCount !== undefined) addDetail('plantCount', plantCount);
  for (const path of ['variety', 'plantingMethod', 'purpose'] as const) {
    const value = slots[path];
    // Only words the farmer really said; the model may not add its own.
    if (
      typeof value === 'string' &&
      value.trim() &&
      value.trim().length <= 160 &&
      normalizeText(ctx.text).includes(normalizeText(value))
    ) {
      addDetail(path, value.trim());
    }
  }
  if (stockCount !== undefined) {
    const evidence = slotEvidence(ctx.item, 'stockCount');
    provenance.push({
      path: 'stockCount',
      value: stockCount,
      source: ctx.source,
      status: saidApprox(
        itemText,
        parseCountFromText(itemText)?.quote ?? String(stockCount),
      )
        ? 'approx'
        : 'auto',
      confidence: evidence.confidence ?? ctx.confidence,
      rawValue: evidence.rawValue ?? itemText,
    });
  }
  if (speciesLabel) {
    if (speciesId) {
      provenance.push({
        path: 'speciesId',
        value: speciesId,
        source: ctx.source,
        status: 'auto',
        confidence: speciesEvidence.confidence ?? ctx.confidence,
        rawValue: speciesEvidence.rawValue ?? (rawLabel || itemText),
      });
    }
    provenance.push({
      path: 'speciesLabel',
      value: speciesLabel,
      source: ctx.source,
      status: 'auto',
      confidence: speciesEvidence.confidence ?? ctx.confidence,
      rawValue: speciesEvidence.rawValue ?? (rawLabel || itemText),
    });
  }
  provenance.push({
    path: 'domain',
    value: domain,
    source: catalogSpecies
      ? 'context'
      : typeof slots.domain === 'string'
        ? ctx.source
        : 'default',
    status: 'auto',
    ...(domainEvidence.rawValue !== undefined
      ? {
          confidence: domainEvidence.confidence ?? ctx.confidence,
          rawValue: domainEvidence.rawValue,
        }
      : {}),
  });
  const drafts: CaptureDraftInput[] = [
    {
      operation: 'CREATE',
      entityType: 'SITE',
      payload: {
        intent: 'create_crop_planting',
        localRef: siteLocalRef,
        siteType,
        name: siteName,
        ...(areaM2 !== undefined ? { areaM2 } : {}),
      },
      fieldProvenance: provenance.filter((entry) =>
        ['siteType', 'name', 'areaM2'].includes(entry.path),
      ),
      missingRequired: [],
      missingRecommended: areaM2 === undefined ? ['area_m2'] : [],
      warnings: [],
      status: 'DRAFT',
    },
    {
      operation: 'CREATE',
      entityType: 'PRODUCTION_UNIT',
      payload: {
        intent: 'create_crop_planting',
        localRef: unitLocalRef,
        siteRef: siteLocalRef,
        ...(speciesLabel
          ? {
              ...(speciesId ? { speciesId } : {}),
              speciesLabel,
              catalogStatus,
            }
          : {}),
        domain,
        ...(stockCount !== undefined ? { stockCount } : {}),
        ...unitDetails,
        ...(planned ? { planned: true } : {}),
        ...(planned && !startDateSlot ? {} : { startDate }),
      },
      fieldProvenance: provenance.filter((entry) =>
        [
          ...Object.keys(unitDetails),
          'speciesId',
          'speciesLabel',
          'domain',
          'stockCount',
          'startDate',
        ].includes(entry.path),
      ),
      missingRequired: speciesLabel ? [] : ['species'],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    },
    {
      operation: 'CREATE',
      entityType: 'EVENT_LOG',
      payload: {
        intent: 'create_crop_planting',
        domain,
        eventType: domain === 'CROP' ? 'planting' : 'observation',
        siteRef: siteLocalRef,
        unitRef: unitLocalRef,
        occurredAt: now,
        note: itemText,
        body: { note: itemText },
      },
      fieldProvenance: [
        {
          path: 'occurredAt',
          value: now,
          source: 'default',
          status: 'auto',
        },
        {
          path: 'note',
          value: itemText,
          source: ctx.source,
          status: 'auto',
        },
      ],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    },
  ];
  // The diary records what happened; a plan has not happened.
  if (planned) drafts.pop();
  refreshMissingRequired(drafts);
  return drafts;
}
