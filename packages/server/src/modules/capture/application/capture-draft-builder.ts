import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { inferOutputTypeFromText } from '../../../shared/text/output-type.util.js';
import {
  extractHouseholdSlots,
  extractProfileSlots,
} from '../../../shared/text/slot-extraction.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import { isValidDateString } from '../../../shared/time/vietnam-time.js';
import { normalizeHouseholdProfilePatch } from '../../access-household/domain/household.js';
import type { ExtractedIntent } from '../../ai-gateway/domain/ai.ports.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import { FARM_PROFILE_FIELDS } from '../../farm-records/domain/farm-records.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import {
  ReferenceCatalogService,
  type SpeciesCandidate,
} from '../../knowledge/application/reference-catalog.service.js';
import { parseSingleAppliedAt } from '../../safety-decision/domain/safety-time.js';
import { speciesCatalogStatus } from '../domain/capture.types.js';
import {
  computeMissingRequired,
  recomputeMissingRequired,
} from '../domain/draft-validator.js';
import {
  type BuildContext,
  CARE_LABEL,
  detectInputEventType,
  farmNameFromReply,
  inferOutputTypeFromDomain,
  inferProductOutputType,
  isAffirmativeReply,
  parseAppliedAtFromText,
  parseQuantityFromText,
  SITE_TYPE_LABEL,
  setProfileDraftField,
} from './capture-support.js';

function slotEvidence(
  item: ExtractedIntent,
  path: string,
): { confidence?: number; rawValue?: unknown } {
  const entry = item.slotProvenance?.[path];
  if (!entry) return {};
  return { confidence: entry.confidence, rawValue: entry.rawQuote };
}

export class CaptureDraftBuilder {
  constructor(
    private readonly catalog: ReferenceCatalogService,
    private readonly products: ProductCatalogService,
    private readonly carePlanning: CarePlanningService,
    private readonly records: FarmRecordsService,
  ) {}

  private async loadUnits(householdId: string) {
    const units = await this.records.listUnits(householdId);
    return units.map((unit) => ({
      id: unit.id,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      domain: unit.domain,
      site: {
        id: unit.site.id,
        name: unit.site.name,
        type: unit.site.type,
      },
    }));
  }

  private async buildInputApplicationDraft(
    ctx: BuildContext,
  ): Promise<CaptureDraftInput[]> {
    const normalized = normalizeText(ctx.text);
    const eventType = detectInputEventType(normalized);
    let unitId =
      typeof ctx.sessionContext.unitId === 'string'
        ? ctx.sessionContext.unitId
        : undefined;
    let siteId =
      typeof ctx.sessionContext.siteId === 'string'
        ? ctx.sessionContext.siteId
        : undefined;
    let targetSource: FieldProvenance['source'] = 'context';
    let matchedUnit = unitId
      ? (ctx.units.find((unit) => unit.id === unitId) ?? null)
      : null;
    if (!unitId && !siteId) {
      matchedUnit = matchCareUnitByText(ctx.units, ctx.text);
      if (matchedUnit) {
        unitId = matchedUnit.id;
        siteId = matchedUnit.siteId;
        targetSource = ctx.source;
      }
    } else if (matchedUnit && !siteId) {
      siteId = matchedUnit.siteId;
    }
    const product = await this.products.findApprovedProductByText(ctx.text);
    const applied = parseAppliedAtFromText(ctx.text, new Date());
    const domainOutputType = inferOutputTypeFromDomain(matchedUnit?.domain);
    const productOutputType = inferProductOutputType(product);
    const textOutputType = inferOutputTypeFromText(ctx.text);
    const outputType = domainOutputType ?? productOutputType ?? textOutputType;
    const quantity = parseQuantityFromText(normalized);
    const careTaskId =
      typeof ctx.sessionContext.careTaskId === 'string' &&
      ctx.sessionContext.careTaskId.trim()
        ? ctx.sessionContext.careTaskId.trim()
        : undefined;
    const provenance: FieldProvenance[] = [
      {
        path: 'eventType',
        value: eventType,
        source: ctx.source,
        status: 'confirmed',
        confidence: ctx.confidence,
      },
    ];
    if (unitId) {
      provenance.push({
        path: 'unitId',
        value: unitId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    }
    if (siteId) {
      provenance.push({
        path: 'siteId',
        value: siteId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    }
    if (product) {
      provenance.push(
        {
          path: 'productKey',
          value: product.productKey,
          source: ctx.source,
          status: 'confirmed',
          confidence: ctx.confidence,
        },
        {
          path: 'productVersion',
          value: product.version,
          source: ctx.source,
          status: 'confirmed',
        },
        {
          path: 'productText',
          value: product.name,
          source: ctx.source,
          status: 'confirmed',
        },
      );
    }
    if (applied) {
      provenance.push(
        {
          path: 'appliedAt',
          value: applied.value,
          source: ctx.source,
          status: 'confirmed',
        },
        {
          path: 'timePrecision',
          value: applied.timePrecision,
          source: ctx.source,
          status: 'confirmed',
        },
      );
    }
    if (outputType) {
      provenance.push({
        path: 'outputType',
        value: outputType,
        source:
          textOutputType && !domainOutputType && !productOutputType
            ? ctx.source
            : matchedUnit || product
              ? 'context'
              : 'default',
        status: 'auto',
      });
    }
    if (quantity) {
      provenance.push({
        path: 'quantity',
        value: quantity,
        source: ctx.source,
        status: 'approx',
      });
    }
    const body: Record<string, unknown> = {
      ...(product
        ? {
            productKey: product.productKey,
            productVersion: product.version,
            productText: product.name,
          }
        : { productText: ctx.text }),
      ...(outputType ? { outputType } : {}),
      ...(applied
        ? {
            appliedAt: applied.value,
            timePrecision: applied.timePrecision,
          }
        : {}),
      ...(quantity ? { quantity } : {}),
      note: ctx.text,
    };
    const draft: CaptureDraftInput = {
      operation: 'CREATE',
      entityType: 'EVENT_LOG',
      payload: {
        intent: 'record_input_application',
        eventType,
        ...(unitId ? { unitId } : {}),
        ...(siteId ? { siteId } : {}),
        ...(product
          ? {
              productKey: product.productKey,
              productVersion: product.version,
              productText: product.name,
            }
          : { productText: ctx.text }),
        ...(applied
          ? {
              appliedAt: applied.value,
              timePrecision: applied.timePrecision,
              occurredAt: applied.at.toISOString(),
            }
          : {}),
        ...(outputType ? { outputType } : {}),
        ...(quantity ? { quantity } : {}),
        ...(careTaskId ? { careTaskId } : {}),
        note: ctx.text,
        body,
      },
      fieldProvenance: provenance,
      missingRequired: [],
      missingRecommended: quantity ? [] : ['quantity'],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([draft]);
    return [draft];
  }

  async buildDrafts(ctx: BuildContext): Promise<CaptureDraftInput[]> {
    if (ctx.intent === 'record_input_application') {
      return this.buildInputApplicationDraft(ctx);
    }
    if (
      ctx.intent === 'declare_farm_profile' ||
      ctx.intent === 'update_farm_profile'
    ) {
      return this.buildFarmProfileDrafts(ctx);
    }
    if (
      ctx.intent === 'onboarding_conversation' ||
      ctx.intent === 'update_household_profile'
    ) {
      return this.buildHouseholdProfileDrafts(ctx);
    }
    const slots = ctx.item.slots ?? {};
    if (ctx.intent === 'request_care_plan') {
      return [
        await this.carePlanning.buildCaptureDraft({
          householdId: ctx.householdId,
          text: ctx.text,
          ...(typeof ctx.sessionContext.unitId === 'string'
            ? { requestedUnitId: ctx.sessionContext.unitId }
            : {}),
          ...(typeof slots.speciesLabel === 'string' &&
          slots.speciesLabel.trim()
            ? { speciesLabel: slots.speciesLabel }
            : {}),
          source: ctx.source,
          confidence: ctx.confidence,
        }),
      ];
    }
    if (ctx.intent === 'create_crop_planting') {
      const rawLabel =
        typeof slots.speciesLabel === 'string' ? slots.speciesLabel.trim() : '';
      const rawId =
        typeof slots.speciesId === 'string' ? slots.speciesId.trim() : '';
      const itemText = ctx.item.rawQuote?.trim() || ctx.text;
      const speciesMatches = await this.catalog.resolveSpeciesText(
        rawLabel || itemText,
      );
      const catalogSpecies =
        speciesMatches.length === 1 && !speciesMatches[0].isGeneric
          ? speciesMatches[0]
          : null;
      const speciesLabel = catalogSpecies?.name ?? rawLabel;
      const speciesId = catalogSpecies?.speciesId ?? rawId;
      const catalogStatus = speciesCatalogStatus(Boolean(catalogSpecies));
      const rawDomain =
        typeof slots.domain === 'string'
          ? slots.domain.trim().toUpperCase()
          : '';
      const domainHint =
        rawDomain === 'CROP' ||
        rawDomain === 'LIVESTOCK' ||
        rawDomain === 'AQUA'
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
      const areaRaw = slots.areaM2;
      const areaM2 = typeof areaRaw === 'number' ? areaRaw : undefined;
      const stockCountRaw = slots.stockCount ?? slots.headCount;
      const stockCount =
        typeof stockCountRaw === 'number' &&
        Number.isInteger(stockCountRaw) &&
        stockCountRaw > 0
          ? stockCountRaw
          : undefined;
      const siteTypeRaw = slots.siteType;
      const defaultSiteType =
        domain === 'LIVESTOCK' ? 'CHUONG' : domain === 'AQUA' ? 'AO' : 'LUONG';
      const siteType =
        typeof siteTypeRaw === 'string' ? siteTypeRaw : defaultSiteType;
      const now = new Date().toISOString();
      const startDateSlot =
        typeof slots.startDate === 'string' &&
        isValidDateString(slots.startDate)
          ? slots.startDate
          : undefined;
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
      if (areaM2 !== undefined) {
        const evidence = slotEvidence(ctx.item, 'areaM2');
        provenance.push({
          path: 'areaM2',
          value: areaM2,
          source: ctx.source,
          status: 'approx',
          confidence: evidence.confidence ?? ctx.confidence,
          rawValue: evidence.rawValue ?? itemText,
        });
      }
      if (stockCount !== undefined) {
        const evidence = slotEvidence(ctx.item, 'stockCount');
        provenance.push({
          path: 'stockCount',
          value: stockCount,
          source: ctx.source,
          status: 'approx',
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
            startDate,
          },
          fieldProvenance: provenance.filter((entry) =>
            [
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
      recomputeMissingRequired(drafts);
      return drafts;
    }

    const eventTypeRaw = slots.eventType;
    const eventType =
      typeof eventTypeRaw === 'string' ? eventTypeRaw.toLowerCase() : '';
    let unitId =
      typeof ctx.sessionContext.unitId === 'string'
        ? ctx.sessionContext.unitId
        : undefined;
    let siteId =
      typeof ctx.sessionContext.siteId === 'string'
        ? ctx.sessionContext.siteId
        : undefined;
    let targetSource: FieldProvenance['source'] = 'context';
    if (!unitId && !siteId) {
      const matched = matchCareUnitByText(ctx.units, ctx.text);
      if (matched) {
        unitId = matched.id;
        siteId = matched.siteId;
        targetSource = ctx.source;
      }
    }
    const now = new Date().toISOString();
    const provenance: FieldProvenance[] = [
      {
        path: 'eventType',
        value: eventType,
        source: ctx.source,
        status: 'auto',
        confidence: ctx.confidence,
      },
      { path: 'occurredAt', value: now, source: 'default', status: 'auto' },
      { path: 'note', value: ctx.text, source: ctx.source, status: 'auto' },
    ];
    if (unitId) {
      provenance.push({
        path: 'unitId',
        value: unitId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    } else if (siteId) {
      provenance.push({
        path: 'siteId',
        value: siteId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    }
    const drafts: CaptureDraftInput[] = [
      {
        operation: 'CREATE',
        entityType: 'EVENT_LOG',
        payload: {
          intent: 'log_care_event',
          eventType,
          ...(unitId ? { unitId } : {}),
          ...(siteId && !unitId ? { siteId } : {}),
          occurredAt: now,
          note: ctx.text,
          body: { note: ctx.text },
        },
        fieldProvenance: provenance,
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      },
    ];
    recomputeMissingRequired(drafts);
    return drafts;
  }

  private async buildHouseholdProfileDrafts(
    ctx: BuildContext,
  ): Promise<CaptureDraftInput[]> {
    const slots = ctx.item.slots ?? {};
    const parsed = extractHouseholdSlots(ctx.text).slots;
    const payload: Record<string, unknown> = {
      intent: ctx.intent,
      rawText: ctx.text,
    };
    const provenance: FieldProvenance[] = [];
    const addField = (
      path: string,
      value: unknown,
      status: 'auto' | 'confirmed' = 'auto',
      evidencePath = path,
      rawFallback: unknown = ctx.text,
    ) => {
      const evidence = slotEvidence(ctx.item, evidencePath);
      payload[path] = value;
      provenance.push({
        path,
        value,
        source: ctx.source,
        status,
        confidence: evidence.confidence ?? ctx.confidence,
        rawValue: evidence.rawValue ?? rawFallback,
      });
    };
    const displayName =
      typeof slots.displayName === 'string' && slots.displayName.trim()
        ? slots.displayName.trim()
        : typeof parsed.displayName === 'string'
          ? parsed.displayName
          : undefined;
    if (displayName) addField('displayName', displayName);
    const goalsRaw = Array.isArray(slots.goals)
      ? slots.goals
      : Array.isArray(parsed.goals)
        ? parsed.goals
        : undefined;
    if (goalsRaw) {
      const goals =
        normalizeHouseholdProfilePatch({ goals: goalsRaw }).goals ?? [];
      if (goals.length > 0) addField('goals', goals);
    }
    const groupsRaw = Array.isArray(slots.sensitiveGroups)
      ? slots.sensitiveGroups
      : Array.isArray(parsed.sensitiveGroups)
        ? parsed.sensitiveGroups
        : undefined;
    if (groupsRaw) {
      const groups =
        normalizeHouseholdProfilePatch({ sensitiveGroups: groupsRaw })
          .sensitiveGroups ?? [];
      if (groups.length > 0) addField('sensitiveGroups', groups);
    }
    const slotProvince =
      typeof slots.provinceCode === 'string' ? slots.provinceCode.trim() : '';
    const slotCommune =
      typeof slots.communeCode === 'string' ? slots.communeCode.trim() : '';
    if (slotProvince && slotCommune) {
      addField('provinceCode', slotProvince.toUpperCase());
      addField('communeCode', slotCommune.toUpperCase());
    } else {
      const resolved = await this.resolveLocationFromText(ctx.text);
      if (resolved) {
        addField('provinceCode', resolved.provinceCode, 'auto', 'provinceText');
        addField('communeCode', resolved.communeCode, 'auto', 'communeText');
      }
    }
    const draft: CaptureDraftInput = {
      operation: 'UPDATE',
      entityType: 'HOUSEHOLD_PROFILE',
      targetId: ctx.householdId,
      payload,
      fieldProvenance: provenance,
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([draft]);
    const drafts: CaptureDraftInput[] = [draft];
    if (ctx.intent === 'onboarding_conversation') {
      const plantingCtx: BuildContext = {
        ...ctx,
        intent: 'create_crop_planting',
        item: { ...ctx.item, intent: 'create_crop_planting' },
      };
      const planting = await this.buildDrafts(plantingCtx);
      drafts.push(...planting);
    }
    return drafts;
  }

  private async buildFarmProfileDrafts(
    ctx: BuildContext,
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
      const resolved = await this.resolveLocationFromText(ctx.text);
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
    const farm = await this.records.findProfileFarm(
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
      recomputeMissingRequired([draft]);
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
    recomputeMissingRequired([draft]);
    return [draft];
  }

  async resolveLocationFromText(
    text: string,
  ): Promise<{ provinceCode: string; communeCode: string } | null> {
    const resolution = await this.catalog.resolveLocationText(text);
    return resolution.match
      ? {
          provinceCode: resolution.match.provinceCode,
          communeCode: resolution.match.communeCode,
        }
      : null;
  }

  private applySpeciesToDrafts(
    drafts: CaptureDraftInput[],
    species: SpeciesCandidate,
    source: 'user_voice' | 'user_text' | 'user_chip',
    rawQuote?: string,
  ): boolean {
    const unitDraft = drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    if (!unitDraft) return false;
    unitDraft.payload.speciesId = species.speciesId;
    unitDraft.payload.speciesLabel = species.name;
    unitDraft.payload.catalogStatus = speciesCatalogStatus(true);
    const rawValue = rawQuote?.trim() || species.name;
    unitDraft.fieldProvenance.push(
      {
        path: 'speciesId',
        value: species.speciesId,
        source,
        status: 'confirmed',
        rawValue,
      },
      {
        path: 'speciesLabel',
        value: species.name,
        source,
        status: 'confirmed',
        rawValue,
      },
    );
    const siteDraft = drafts.find((draft) => draft.entityType === 'SITE');
    if (siteDraft && typeof siteDraft.payload.siteType === 'string') {
      const name = `${SITE_TYPE_LABEL[siteDraft.payload.siteType] ?? 'Luống'} ${species.name}`;
      siteDraft.payload.name = name;
      const existing = siteDraft.fieldProvenance.find(
        (entry) => entry.path === 'name',
      );
      if (existing) existing.value = name;
    }
    return true;
  }

  async applyClarificationReply(
    drafts: CaptureDraftInput[],
    text: string,
    source: 'user_voice' | 'user_text' | 'user_chip',
    units: BuildContext['units'],
    extractedItems: ExtractedIntent[] = [],
    householdId?: string,
    previousOptions: Array<{ value: string; label: string }> = [],
  ): Promise<boolean> {
    const missing = computeMissingRequired(drafts);
    let changed = false;
    const careDraft = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
    if (
      careDraft &&
      householdId &&
      (missing.includes('target') ||
        missing.includes('template') ||
        missing.includes('startDate'))
    ) {
      const matched = matchCareUnitByText(units, text);
      const existingUnitId =
        typeof careDraft.payload.unitId === 'string' &&
        careDraft.payload.unitId.trim()
          ? careDraft.payload.unitId
          : undefined;
      const requestedUnitId = matched?.id ?? existingUnitId;
      const before = JSON.stringify(careDraft.payload);
      const rebuilt = await this.carePlanning.buildCaptureDraft({
        householdId,
        text,
        ...(requestedUnitId ? { requestedUnitId } : {}),
        source,
        confidence: 1,
      });
      careDraft.payload = rebuilt.payload;
      careDraft.fieldProvenance = rebuilt.fieldProvenance;
      careDraft.missingRequired = rebuilt.missingRequired;
      careDraft.missingRecommended = rebuilt.missingRecommended;
      careDraft.warnings = rebuilt.warnings;
      if (
        before !== JSON.stringify(careDraft.payload) ||
        rebuilt.missingRequired.length !== missing.length
      ) {
        changed = true;
      }
    }
    if (missing.includes('species')) {
      const candidates = await this.catalog.resolveSpeciesText(text);
      let species: SpeciesCandidate | null =
        candidates.length === 1 && !candidates[0].isGeneric
          ? candidates[0]
          : null;
      if (!species && isAffirmativeReply(text)) {
        const option = previousOptions.find((item) => item.label.trim());
        if (option) {
          const entries = await this.catalog.resolveAlias(
            option.label || option.value,
          );
          const entry = entries.find(
            (item) => item.kind === 'SPECIES' && !item.isGeneric,
          );
          if (entry) {
            species = {
              speciesId: entry.code ?? entry.id,
              name: entry.name,
              isGeneric: entry.isGeneric,
              matchedAlias: entry.name,
            };
          }
        }
      }
      if (species && this.applySpeciesToDrafts(drafts, species, source, text)) {
        changed = true;
      }
    }
    if (missing.includes('target')) {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      const matched = matchCareUnitByText(units, text);
      if (eventDraft && matched) {
        eventDraft.payload.unitId = matched.id;
        eventDraft.payload.siteId = matched.siteId;
        eventDraft.fieldProvenance.push(
          {
            path: 'unitId',
            value: matched.id,
            source,
            status: 'confirmed',
          },
          {
            path: 'siteId',
            value: matched.siteId,
            source,
            status: 'confirmed',
          },
        );
        if (
          eventDraft.payload.intent === 'record_input_application' &&
          !eventDraft.payload.outputType
        ) {
          const outputType = inferOutputTypeFromDomain(matched.domain);
          if (outputType) {
            eventDraft.payload.outputType = outputType;
            eventDraft.fieldProvenance.push({
              path: 'outputType',
              value: outputType,
              source: 'context',
              status: 'auto',
            });
          }
        }
        changed = true;
      }
    }
    const applicationDraft = drafts.find(
      (draft) => draft.payload.intent === 'record_input_application',
    );
    if (applicationDraft && missing.includes('product')) {
      const product = await this.products.findApprovedProductByText(text);
      if (product) {
        applicationDraft.payload.productKey = product.productKey;
        applicationDraft.payload.productVersion = product.version;
        applicationDraft.payload.productText = product.name;
        applicationDraft.fieldProvenance.push(
          {
            path: 'productKey',
            value: product.productKey,
            source,
            status: 'confirmed',
          },
          {
            path: 'productVersion',
            value: product.version,
            source,
            status: 'confirmed',
          },
          {
            path: 'productText',
            value: product.name,
            source,
            status: 'confirmed',
          },
        );
        if (!applicationDraft.payload.outputType) {
          const outputType = inferProductOutputType(product);
          if (outputType) {
            applicationDraft.payload.outputType = outputType;
            applicationDraft.fieldProvenance.push({
              path: 'outputType',
              value: outputType,
              source: 'context',
              status: 'auto',
            });
          }
        }
        changed = true;
      }
    }
    if (applicationDraft && missing.includes('appliedAt')) {
      const applied = parseAppliedAtFromText(text, new Date());
      if (applied) {
        applicationDraft.payload.appliedAt = applied.value;
        applicationDraft.payload.timePrecision = applied.timePrecision;
        applicationDraft.payload.occurredAt = applied.at.toISOString();
        applicationDraft.fieldProvenance.push(
          {
            path: 'appliedAt',
            value: applied.value,
            source,
            status: 'confirmed',
          },
          {
            path: 'timePrecision',
            value: applied.timePrecision,
            source,
            status: 'confirmed',
          },
        );
        changed = true;
      }
    }
    if (applicationDraft && missing.includes('outputType')) {
      const outputType = inferOutputTypeFromText(text);
      if (outputType) {
        applicationDraft.payload.outputType = outputType;
        applicationDraft.fieldProvenance.push({
          path: 'outputType',
          value: outputType,
          source,
          status: 'confirmed',
        });
        changed = true;
      }
    }
    if (missing.includes('eventType')) {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      const normalized = normalizeText(text);
      const detected = Object.keys(CARE_LABEL).find((key) => {
        const label = CARE_LABEL[key];
        return label ? normalized.includes(normalizeText(label)) : false;
      });
      if (eventDraft && detected) {
        eventDraft.payload.eventType = detected;
        eventDraft.fieldProvenance.push({
          path: 'eventType',
          value: detected,
          source,
          status: 'confirmed',
        });
        changed = true;
      }
    }
    const householdDraft = drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    const extractedEvidence = (
      path: string,
    ): { confidence?: number; rawValue?: unknown } => {
      for (const item of extractedItems) {
        const meta = item.slotProvenance?.[path];
        if (meta)
          return { confidence: meta.confidence, rawValue: meta.rawQuote };
      }
      return { rawValue: text };
    };
    if (householdDraft) {
      const resolved = await this.resolveLocationFromText(text);
      if (resolved) {
        setProfileDraftField(
          householdDraft,
          'provinceCode',
          resolved.provinceCode,
          source,
          'confirmed',
          extractedEvidence('provinceText'),
        );
        setProfileDraftField(
          householdDraft,
          'communeCode',
          resolved.communeCode,
          source,
          'confirmed',
          extractedEvidence('communeText'),
        );
        changed = true;
      }
      const shouldParseFields =
        missing.includes('householdProfileUpdate') ||
        householdDraft.payload.intent === 'update_household_profile' ||
        householdDraft.payload.intent === 'onboarding_conversation';
      if (shouldParseFields) {
        const fromExtraction: Record<string, unknown> = {};
        for (const item of extractedItems) {
          if (!item.slots) continue;
          for (const key of [
            'displayName',
            'goals',
            'sensitiveGroups',
            'provinceCode',
            'communeCode',
          ]) {
            if (item.slots[key] !== undefined)
              fromExtraction[key] = item.slots[key];
          }
        }
        const parsed = extractHouseholdSlots(text).slots;
        const candidate: Record<string, unknown> = {
          ...parsed,
          ...fromExtraction,
        };
        if (
          typeof candidate.displayName === 'string' &&
          candidate.displayName.trim()
        ) {
          setProfileDraftField(
            householdDraft,
            'displayName',
            candidate.displayName.trim(),
            source,
            'confirmed',
            extractedEvidence('displayName'),
          );
          changed = true;
        }
        if (Array.isArray(candidate.goals)) {
          const goals =
            normalizeHouseholdProfilePatch({ goals: candidate.goals }).goals ??
            [];
          if (goals.length > 0) {
            setProfileDraftField(
              householdDraft,
              'goals',
              goals,
              source,
              'confirmed',
              extractedEvidence('goals'),
            );
            changed = true;
          }
        }
        if (Array.isArray(candidate.sensitiveGroups)) {
          const groups =
            normalizeHouseholdProfilePatch({
              sensitiveGroups: candidate.sensitiveGroups,
            }).sensitiveGroups ?? [];
          if (groups.length > 0) {
            setProfileDraftField(
              householdDraft,
              'sensitiveGroups',
              groups,
              source,
              'confirmed',
              extractedEvidence('sensitiveGroups'),
            );
            changed = true;
          }
        }
        if (candidate.provinceCode && candidate.communeCode) {
          const patch = normalizeHouseholdProfilePatch({
            provinceCode: candidate.provinceCode,
            communeCode: candidate.communeCode,
          });
          setProfileDraftField(
            householdDraft,
            'provinceCode',
            patch.provinceCode,
            source,
            'confirmed',
            extractedEvidence('provinceCode'),
          );
          setProfileDraftField(
            householdDraft,
            'communeCode',
            patch.communeCode,
            source,
            'confirmed',
            extractedEvidence('communeCode'),
          );
          changed = true;
        }
      }
    }
    const profileDraft = drafts.find(
      (draft) => draft.entityType === 'FARM_PROFILE',
    );
    if (profileDraft) {
      if (missing.includes('profile') && isAffirmativeReply(text)) {
        profileDraft.operation = 'CREATE';
        delete profileDraft.targetId;
        delete profileDraft.baseVersion;
        profileDraft.payload.intent = 'declare_farm_profile';
        changed = true;
      }
      if (missing.includes('farmName')) {
        const name = farmNameFromReply(text);
        if (name) {
          setProfileDraftField(
            profileDraft,
            'displayName',
            name,
            source,
            'confirmed',
          );
          changed = true;
        }
      }
      if (missing.includes('location')) {
        const resolved = await this.resolveLocationFromText(text);
        if (resolved) {
          setProfileDraftField(
            profileDraft,
            'provinceCode',
            resolved.provinceCode,
            source,
            'confirmed',
          );
          setProfileDraftField(
            profileDraft,
            'communeCode',
            resolved.communeCode,
            source,
            'confirmed',
          );
          changed = true;
        }
      }
      if (missing.includes('profileUpdate')) {
        const slotsFromExtraction: Record<string, unknown> = {};
        for (const item of extractedItems) {
          if (!item.slots) continue;
          Object.assign(slotsFromExtraction, item.slots);
        }
        const parsed = extractProfileSlots(text).slots;
        const candidate: Record<string, unknown> = {
          ...parsed,
          ...slotsFromExtraction,
        };
        for (const field of [
          'displayName',
          'areaM2',
          'purpose',
          'soilType',
          'soilNotes',
          'baselineInputNote',
          'waterSource',
        ]) {
          const value = candidate[field];
          if (typeof value === 'string' && value.trim() && field !== 'areaM2') {
            setProfileDraftField(
              profileDraft,
              field,
              value.trim(),
              source,
              'confirmed',
            );
            changed = true;
          } else if (
            field === 'areaM2' &&
            typeof value === 'number' &&
            Number.isFinite(value) &&
            value > 0
          ) {
            setProfileDraftField(
              profileDraft,
              field,
              value,
              source,
              'confirmed',
            );
            changed = true;
          }
        }
        const resolved = await this.resolveLocationFromText(text);
        if (resolved) {
          setProfileDraftField(
            profileDraft,
            'provinceCode',
            resolved.provinceCode,
            source,
            'confirmed',
          );
          setProfileDraftField(
            profileDraft,
            'communeCode',
            resolved.communeCode,
            source,
            'confirmed',
          );
          changed = true;
        }
      }
    }
    if (changed) {
      recomputeMissingRequired(drafts);
    }
    return changed;
  }

  async applyChip(
    drafts: CaptureDraftInput[],
    chip: { slot: string; value: unknown; label?: string },
    householdId: string,
  ): Promise<boolean> {
    // Options for a missing CARE_PLAN template carry unit ids as values, even
    // when a client cannot derive a specific chip slot. Prefer an exact unit
    // id over slot/label interpretation.
    const careDraft = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
    if (careDraft && typeof chip.value === 'string' && chip.value.trim()) {
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === chip.value);
      if (unit) {
        return this.applyCarePlanUnitChip(
          drafts,
          careDraft,
          unit.id,
          householdId,
        );
      }
    }
    const householdDraft = drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (householdDraft) {
      if (chip.slot === 'householdLocation' || chip.slot === 'location') {
        const resolved = await this.resolveLocationFromText(
          String(chip.value ?? chip.label ?? ''),
        );
        if (!resolved) return false;
        setProfileDraftField(
          householdDraft,
          'provinceCode',
          resolved.provinceCode,
          'user_chip',
          'confirmed',
        );
        setProfileDraftField(
          householdDraft,
          'communeCode',
          resolved.communeCode,
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
      if (chip.slot === 'householdGoal' || chip.slot === 'householdGoals') {
        const values = Array.isArray(chip.value) ? chip.value : [chip.value];
        const goals =
          normalizeHouseholdProfilePatch({ goals: values }).goals ?? [];
        if (goals.length === 0) return false;
        setProfileDraftField(
          householdDraft,
          'goals',
          goals,
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
      if (
        chip.slot === 'householdSensitiveGroup' ||
        chip.slot === 'householdSensitiveGroups'
      ) {
        const values = Array.isArray(chip.value) ? chip.value : [chip.value];
        const groups =
          normalizeHouseholdProfilePatch({ sensitiveGroups: values })
            .sensitiveGroups ?? [];
        if (groups.length === 0) return false;
        setProfileDraftField(
          householdDraft,
          'sensitiveGroups',
          groups,
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
      if (chip.slot === 'householdDisplayName') {
        if (typeof chip.value !== 'string' || !chip.value.trim()) return false;
        setProfileDraftField(
          householdDraft,
          'displayName',
          chip.value.trim(),
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
    }
    if (chip.slot === 'species') {
      const entry = await this.catalog.resolveAlias(String(chip.value));
      const speciesEntry = entry.find((e) => e.kind === 'SPECIES');
      if (!speciesEntry) return false;
      return this.applyClarificationReply(
        drafts,
        speciesEntry.name,
        'user_chip',
        await this.loadUnits(householdId),
        [],
        householdId,
      );
    }
    if (chip.slot === 'target') {
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === chip.value);
      if (!unit) return false;
      if (careDraft) {
        return this.applyCarePlanUnitChip(
          drafts,
          careDraft,
          unit.id,
          householdId,
        );
      }
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      if (!eventDraft) return false;
      eventDraft.payload.unitId = unit.id;
      eventDraft.payload.siteId = unit.siteId;
      eventDraft.fieldProvenance.push(
        {
          path: 'unitId',
          value: unit.id,
          source: 'user_chip',
          status: 'confirmed',
        },
        {
          path: 'siteId',
          value: unit.siteId,
          source: 'user_chip',
          status: 'confirmed',
        },
      );
      if (
        eventDraft.payload.intent === 'record_input_application' &&
        !eventDraft.payload.outputType
      ) {
        const outputType = inferOutputTypeFromDomain(unit.domain);
        if (outputType) eventDraft.payload.outputType = outputType;
      }
      recomputeMissingRequired(drafts);
      return true;
    }
    if (chip.slot === 'product') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      const product = await this.products.findProductByKey(String(chip.value));
      if (product?.status !== 'APPROVED') return false;
      applicationDraft.payload.productKey = product.productKey;
      applicationDraft.payload.productVersion = product.version;
      applicationDraft.payload.productText = product.name;
      applicationDraft.fieldProvenance.push(
        {
          path: 'productKey',
          value: product.productKey,
          source: 'user_chip',
          status: 'confirmed',
        },
        {
          path: 'productVersion',
          value: product.version,
          source: 'user_chip',
          status: 'confirmed',
        },
      );
      if (!applicationDraft.payload.outputType) {
        const outputType = inferProductOutputType(product);
        if (outputType) applicationDraft.payload.outputType = outputType;
      }
      recomputeMissingRequired(drafts);
      return true;
    }
    if (chip.slot === 'appliedAt') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      try {
        const parsed = parseSingleAppliedAt(String(chip.value));
        applicationDraft.payload.appliedAt = String(chip.value);
        applicationDraft.payload.timePrecision = parsed.timePrecision;
        applicationDraft.payload.occurredAt = parsed.appliedAt.toISOString();
        applicationDraft.fieldProvenance.push({
          path: 'appliedAt',
          value: chip.value,
          source: 'user_chip',
          status: 'confirmed',
        });
        recomputeMissingRequired(drafts);
        return true;
      } catch {
        return false;
      }
    }
    if (chip.slot === 'outputType') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      const value = String(chip.value).toUpperCase();
      applicationDraft.payload.outputType = value;
      applicationDraft.fieldProvenance.push({
        path: 'outputType',
        value,
        source: 'user_chip',
        status: 'confirmed',
      });
      recomputeMissingRequired(drafts);
      return true;
    }
    if (chip.slot === 'eventType') {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      if (!eventDraft) return false;
      eventDraft.payload.eventType = String(chip.value);
      eventDraft.fieldProvenance.push({
        path: 'eventType',
        value: chip.value,
        source: 'user_chip',
        status: 'confirmed',
      });
      recomputeMissingRequired(drafts);
      return true;
    }
    return false;
  }

  private async applyCarePlanUnitChip(
    drafts: CaptureDraftInput[],
    careDraft: CaptureDraftInput,
    unitId: string,
    householdId: string,
  ): Promise<boolean> {
    const rebuilt = await this.carePlanning.buildCaptureDraft({
      householdId,
      requestedUnitId: unitId,
      source: 'user_chip',
      confidence: 1,
    });
    careDraft.payload = rebuilt.payload;
    careDraft.fieldProvenance = rebuilt.fieldProvenance;
    careDraft.missingRequired = rebuilt.missingRequired;
    careDraft.missingRecommended = rebuilt.missingRecommended;
    careDraft.warnings = rebuilt.warnings;
    recomputeMissingRequired(drafts);
    return true;
  }
}
