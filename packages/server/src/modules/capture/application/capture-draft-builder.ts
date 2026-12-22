import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import {
  isHouseholdGoal,
  isSensitiveGroup,
} from '../../../shared/household-profile.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { inferOutputTypeFromText } from '../../../shared/text/output-type.util.js';
import {
  extractHouseholdSlots,
  extractProfileSlots,
  parseAreaFromText,
  parseCountFromText,
} from '../../../shared/text/slot-extraction.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import { isValidDateString } from '../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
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
  type ExistingHouseholdProfile,
  isDeferReplyText,
  markSlotDeferred,
  resolveChipInput,
  sameHouseholdValue,
  stripOptionPrefix,
} from '../domain/household-planner.js';
import {
  type BuildContext,
  CARE_LABEL,
  canonicalGoalValues,
  canonicalSensitiveGroupValues,
  detectInputEventType,
  farmNameFromReply,
  inferOutputTypeFromDomain,
  inferProductOutputType,
  invalidateCropDependents,
  isAffirmativeReply,
  parseAppliedAtFromText,
  parseQuantityFromText,
  removeDraftField,
  SITE_TYPE_LABEL,
  setProfileDraftField,
  siteDraftForUnit,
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
    private readonly households: HouseholdService,
  ) {}

  private async loadExistingHousehold(
    householdId: string,
    provided?: ExistingHouseholdProfile,
  ): Promise<ExistingHouseholdProfile> {
    if (provided) return provided;
    const { household } = await this.households.getHousehold(householdId);
    return {
      displayName: household.displayName,
      provinceCode: household.provinceCode,
      communeCode: household.communeCode,
      goals: household.goals ?? [],
      sensitiveGroups: household.sensitiveGroups ?? [],
    };
  }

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
    const eventText = ctx.item.rawQuote?.trim() || ctx.text;
    const eventType = detectInputEventType(eventText);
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
    const applied = parseAppliedAtFromText(eventText, new Date());
    const domainOutputType = inferOutputTypeFromDomain(matchedUnit?.domain);
    const productOutputType = inferProductOutputType(product);
    const textOutputType = inferOutputTypeFromText(ctx.text);
    const outputType = domainOutputType ?? productOutputType ?? textOutputType;
    const quantity = parseQuantityFromText(eventText);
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
      const parsedArea = extractProfileSlots(ctx.text).slots.areaM2;
      const areaM2 =
        typeof areaRaw === 'number'
          ? areaRaw
          : typeof parsedArea === 'number'
            ? parsedArea
            : undefined;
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
    const eventText = ctx.item.rawQuote?.trim() || ctx.text;
    const reference = new Date();
    const applied = parseAppliedAtFromText(eventText, reference);
    const now = reference.toISOString();
    const occurredAt = applied ? applied.at.toISOString() : now;
    const provenance: FieldProvenance[] = [
      {
        path: 'eventType',
        value: eventType,
        source: ctx.source,
        status: 'auto',
        confidence: ctx.confidence,
      },
      {
        path: 'occurredAt',
        value: occurredAt,
        source: applied ? ctx.source : 'default',
        status: applied ? 'confirmed' : 'auto',
        ...(applied ? { confidence: ctx.confidence } : {}),
      },
      ...(applied
        ? [
            {
              path: 'timePrecision',
              value: applied.timePrecision,
              source: ctx.source,
              status: 'confirmed' as const,
            },
          ]
        : []),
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
          occurredAt,
          ...(applied ? { timePrecision: applied.timePrecision } : {}),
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
    const existing =
      ctx.existingHousehold ??
      (await this.loadExistingHousehold(ctx.householdId));
    const isUpdate = ctx.intent === 'update_household_profile';
    const payload: Record<string, unknown> = {
      intent: ctx.intent,
      rawText: ctx.text,
    };
    const provenance: FieldProvenance[] = [];
    const addField = (
      path: string,
      value: unknown,
      source: FieldProvenance['source'] = ctx.source,
      status: FieldProvenance['status'] = 'auto',
      evidencePath = path,
      rawFallback: unknown = ctx.text,
      confidenceFallback = ctx.confidence,
    ) => {
      const evidence = slotEvidence(ctx.item, evidencePath);
      payload[path] = value;
      provenance.push({
        path,
        value,
        source,
        status,
        confidence: evidence.confidence ?? confidenceFallback,
        rawValue: evidence.rawValue ?? rawFallback,
      });
    };
    const shouldSkipUnchanged = (path: string, value: unknown) =>
      isUpdate && sameHouseholdValue(path, value, existing);

    const displayName =
      typeof slots.displayName === 'string' && slots.displayName.trim()
        ? slots.displayName.trim()
        : typeof parsed.displayName === 'string'
          ? parsed.displayName
          : undefined;
    if (displayName && !shouldSkipUnchanged('displayName', displayName)) {
      addField('displayName', displayName);
    }

    const goalsRaw = Array.isArray(slots.goals)
      ? slots.goals
      : Array.isArray(parsed.goals)
        ? parsed.goals
        : undefined;
    if (goalsRaw) {
      const goals =
        normalizeHouseholdProfilePatch({
          goals: canonicalGoalValues(goalsRaw),
        }).goals ?? [];
      if (goals.length > 0 && !shouldSkipUnchanged('goals', goals)) {
        addField('goals', goals);
      }
    }
    const groupsRaw = Array.isArray(slots.sensitiveGroups)
      ? slots.sensitiveGroups
      : Array.isArray(parsed.sensitiveGroups)
        ? parsed.sensitiveGroups
        : undefined;
    if (groupsRaw) {
      const groups =
        normalizeHouseholdProfilePatch({
          sensitiveGroups: canonicalSensitiveGroupValues(groupsRaw),
        }).sensitiveGroups ?? [];
      if (
        groups.length > 0 &&
        !shouldSkipUnchanged('sensitiveGroups', groups)
      ) {
        addField('sensitiveGroups', groups);
      }
    }

    let locationPair: { provinceCode: string; communeCode: string } | null =
      null;
    const slotProvince =
      typeof slots.provinceCode === 'string' ? slots.provinceCode.trim() : '';
    const slotCommune =
      typeof slots.communeCode === 'string' ? slots.communeCode.trim() : '';
    if (slotProvince && slotCommune) {
      locationPair = {
        provinceCode: slotProvince.toUpperCase(),
        communeCode: slotCommune.toUpperCase(),
      };
    } else {
      const resolved = await this.resolveLocationFromText(ctx.text);
      if (resolved) locationPair = resolved;
    }
    if (locationPair) {
      const unchangedLocation =
        isUpdate &&
        sameHouseholdValue(
          'provinceCode',
          locationPair.provinceCode,
          existing,
        ) &&
        sameHouseholdValue('communeCode', locationPair.communeCode, existing);
      if (!unchangedLocation) {
        addField(
          'provinceCode',
          locationPair.provinceCode,
          ctx.source,
          'auto',
          'provinceText',
        );
        addField(
          'communeCode',
          locationPair.communeCode,
          ctx.source,
          'auto',
          'communeText',
        );
      }
    } else if (
      ctx.intent === 'onboarding_conversation' &&
      typeof existing.provinceCode === 'string' &&
      existing.provinceCode.trim() &&
      typeof existing.communeCode === 'string' &&
      existing.communeCode.trim()
    ) {
      addField(
        'provinceCode',
        existing.provinceCode.trim().toUpperCase(),
        'context',
        'confirmed',
        'provinceCode',
        existing.provinceCode,
        1,
      );
      addField(
        'communeCode',
        existing.communeCode.trim().toUpperCase(),
        'context',
        'confirmed',
        'communeCode',
        existing.communeCode,
        1,
      );
    }

    if (ctx.intent === 'onboarding_conversation') {
      // Merge known profile fields into the onboarding snapshot so they are
      // visible on the confirmation card and never re-asked.
      if (
        !Object.hasOwn(payload, 'displayName') &&
        typeof existing.displayName === 'string' &&
        existing.displayName.trim()
      ) {
        addField(
          'displayName',
          existing.displayName.trim(),
          'context',
          'confirmed',
          'displayName',
          existing.displayName,
          1,
        );
      }
      if (
        !Object.hasOwn(payload, 'goals') &&
        Array.isArray(existing.goals) &&
        existing.goals.length > 0
      ) {
        addField(
          'goals',
          [...existing.goals],
          'context',
          'confirmed',
          'goals',
          existing.goals.join(', '),
          1,
        );
      }
      if (
        !Object.hasOwn(payload, 'sensitiveGroups') &&
        Array.isArray(existing.sensitiveGroups) &&
        existing.sensitiveGroups.length > 0
      ) {
        addField(
          'sensitiveGroups',
          [...existing.sensitiveGroups],
          'context',
          'confirmed',
          'sensitiveGroups',
          existing.sensitiveGroups.join(', '),
          1,
        );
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
    const drafts: CaptureDraftInput[] = [draft];
    if (ctx.intent === 'onboarding_conversation') {
      const unitSlots = [
        'speciesLabel',
        'speciesId',
        'areaM2',
        'stockCount',
        'headCount',
        'siteType',
        'startDate',
        'domain',
        'ageDays',
        'ageMonths',
      ] as const;
      const explicitUnitContent = unitSlots
        .filter((key) => key !== 'domain')
        .some((key) => slots[key] !== undefined);
      const hasUnitContent =
        explicitUnitContent ||
        (slots.domain !== undefined && ctx.units.length === 0);
      const shouldBuildUnit =
        hasUnitContent ||
        Boolean(ctx.sessionContext.unitId) ||
        Boolean(ctx.sessionContext.siteId) ||
        ctx.units.length === 0;
      if (shouldBuildUnit) {
        const plantingCtx: BuildContext = {
          ...ctx,
          intent: 'create_crop_planting',
          item: { ...ctx.item, intent: 'create_crop_planting' },
          existingHousehold: existing,
        };
        const planting = await this.buildDrafts(plantingCtx);
        drafts.push(...planting);
      }
    }
    recomputeMissingRequired(drafts, existing);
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

  private applyScaleToDrafts(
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

  private applyStartDateFromReply(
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

  async applyClarificationReply(
    drafts: CaptureDraftInput[],
    text: string,
    source: 'user_voice' | 'user_text' | 'user_chip',
    units: BuildContext['units'],
    extractedItems: ExtractedIntent[] = [],
    householdId?: string,
    previousOptions: Array<{ value: string; label: string }> = [],
    existingHousehold?: ExistingHouseholdProfile,
    askedSlot?: string,
  ): Promise<boolean> {
    const missing = computeMissingRequired(drafts);
    let changed = false;
    const existing = householdId
      ? await this.loadExistingHousehold(householdId, existingHousehold)
      : existingHousehold;
    const correctionMatch = /\b(?:mà|ma)\s+(?:là|la)\s+(.+)$/i.exec(text);
    const correctedText = correctionMatch?.[1]?.trim() || text;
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
    const speciesCue =
      missing.includes('species') ||
      askedSlot === 'species' ||
      /\b(?:khong phai|ma la|doi thanh|doi sang)\b/.test(normalizeText(text)) ||
      extractedItems.some(
        (item) =>
          item.intent === 'create_crop_planting' &&
          typeof item.slots?.speciesLabel === 'string',
      );
    if (speciesCue) {
      const cleaned = stripOptionPrefix(correctedText);
      const candidates = await this.catalog.resolveSpeciesText(cleaned);
      let species: SpeciesCandidate | null =
        candidates.length === 1 && !candidates[0].isGeneric
          ? candidates[0]
          : null;
      if (!species) {
        const byAlias = await this.catalog.resolveAlias(cleaned);
        const speciesEntry = byAlias.find(
          (item) => item.kind === 'SPECIES' && !item.isGeneric,
        );
        if (speciesEntry) {
          const domain =
            speciesEntry.metadata &&
            typeof speciesEntry.metadata === 'object' &&
            'domain' in speciesEntry.metadata
              ? String(
                  (speciesEntry.metadata as Record<string, unknown>).domain,
                )
              : undefined;
          species = {
            speciesId: speciesEntry.code ?? speciesEntry.id,
            name: speciesEntry.name,
            isGeneric: speciesEntry.isGeneric,
            matchedAlias: speciesEntry.name,
            ...(domain === 'CROP' || domain === 'LIVESTOCK' || domain === 'AQUA'
              ? { domain }
              : {}),
          };
        }
      }
      if (!species && isAffirmativeReply(cleaned)) {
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
      if (
        species &&
        this.applySpeciesToDrafts(drafts, species, source, cleaned || text)
      ) {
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
      const isUpdate =
        householdDraft.payload.intent === 'update_household_profile';
      const setHouseholdField = (
        path: string,
        value: unknown,
        status: FieldProvenance['status'] = 'confirmed',
        evidencePath = path,
      ): boolean => {
        if (isUpdate && sameHouseholdValue(path, value, existing)) {
          return removeDraftField(householdDraft, path);
        }
        setProfileDraftField(
          householdDraft,
          path,
          value,
          source,
          status,
          extractedEvidence(evidencePath),
        );
        return true;
      };
      const setHouseholdLocation = (
        pair: { provinceCode: string; communeCode: string },
        evidenceProvince = 'provinceText',
        evidenceCommune = 'communeText',
      ): boolean => {
        if (
          isUpdate &&
          sameHouseholdValue('provinceCode', pair.provinceCode, existing) &&
          sameHouseholdValue('communeCode', pair.communeCode, existing)
        ) {
          const removedProvince = removeDraftField(
            householdDraft,
            'provinceCode',
          );
          const removedCommune = removeDraftField(
            householdDraft,
            'communeCode',
          );
          return removedProvince || removedCommune;
        }
        setProfileDraftField(
          householdDraft,
          'provinceCode',
          pair.provinceCode,
          source,
          'confirmed',
          extractedEvidence(evidenceProvince),
        );
        setProfileDraftField(
          householdDraft,
          'communeCode',
          pair.communeCode,
          source,
          'confirmed',
          extractedEvidence(evidenceCommune),
        );
        return true;
      };
      const cleanedText = stripOptionPrefix(text);
      const resolved =
        (correctedText.trim() !== text.trim()
          ? await this.resolveLocationFromText(stripOptionPrefix(correctedText))
          : null) ?? (await this.resolveLocationFromText(cleanedText));
      if (resolved && setHouseholdLocation(resolved)) {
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
          candidate.displayName.trim() &&
          setHouseholdField('displayName', candidate.displayName.trim())
        ) {
          changed = true;
        } else if (
          askedSlot === 'displayName' &&
          typeof cleanedText === 'string' &&
          cleanedText.trim() &&
          !isDeferReplyText(cleanedText)
        ) {
          const name = cleanedText
            .trim()
            .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
            .replace(/[.!?]+$/g, '')
            .trim();
          if (
            name &&
            name.length <= 160 &&
            setHouseholdField('displayName', name)
          ) {
            changed = true;
          }
        }
        if (Array.isArray(candidate.goals)) {
          const goals =
            normalizeHouseholdProfilePatch({
              goals: canonicalGoalValues(candidate.goals),
            }).goals ?? [];
          if (goals.length > 0 && setHouseholdField('goals', goals)) {
            changed = true;
          }
        } else if (askedSlot === 'goals') {
          const recognized = canonicalGoalValues(cleanedText).filter((value) =>
            isHouseholdGoal(value),
          );
          if (recognized.length > 0) {
            const goals =
              normalizeHouseholdProfilePatch({ goals: recognized }).goals ?? [];
            if (goals.length > 0 && setHouseholdField('goals', goals)) {
              changed = true;
            }
          }
        }
        if (Array.isArray(candidate.sensitiveGroups)) {
          const groups =
            normalizeHouseholdProfilePatch({
              sensitiveGroups: canonicalSensitiveGroupValues(
                candidate.sensitiveGroups,
              ),
            }).sensitiveGroups ?? [];
          if (
            groups.length > 0 &&
            setHouseholdField('sensitiveGroups', groups)
          ) {
            changed = true;
          }
        } else if (askedSlot === 'sensitiveGroups') {
          const recognized = canonicalSensitiveGroupValues(cleanedText).filter(
            (value) => isSensitiveGroup(value),
          );
          if (recognized.length > 0) {
            const groups =
              normalizeHouseholdProfilePatch({
                sensitiveGroups: recognized,
              }).sensitiveGroups ?? [];
            if (
              groups.length > 0 &&
              setHouseholdField('sensitiveGroups', groups)
            ) {
              changed = true;
            }
          }
        }
        if (candidate.provinceCode && candidate.communeCode) {
          const patch = normalizeHouseholdProfilePatch({
            provinceCode: candidate.provinceCode,
            communeCode: candidate.communeCode,
          });
          if (
            patch.provinceCode &&
            patch.communeCode &&
            setHouseholdLocation(
              {
                provinceCode: patch.provinceCode,
                communeCode: patch.communeCode,
              },
              'provinceCode',
              'communeCode',
            )
          ) {
            changed = true;
          }
        }
      }
      const scaleCue =
        askedSlot === 'productionScale' ||
        /\b(?:khong phai|ma la|doi thanh)\b/.test(normalizeText(text));
      if (
        scaleCue &&
        this.applyScaleToDrafts(
          drafts,
          stripOptionPrefix(
            correctedText !== text ? correctedText : cleanedText,
          ),
          source,
          text,
        )
      ) {
        changed = true;
      }
    } else if (
      (askedSlot === 'productionScale' ||
        /\b(?:khong phai|ma la|doi thanh)\b/.test(normalizeText(text))) &&
      this.applyScaleToDrafts(
        drafts,
        stripOptionPrefix(correctedText !== text ? correctedText : text),
        source,
        text,
      )
    ) {
      changed = true;
    }
    if (
      askedSlot === 'productionStart' &&
      this.applyStartDateFromReply(drafts, stripOptionPrefix(text), source)
    ) {
      changed = true;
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
      recomputeMissingRequired(drafts, existing);
    }
    return changed;
  }

  async applyChip(
    drafts: CaptureDraftInput[],
    chip: { slot: string; value: unknown; label?: string },
    householdId: string,
    existingHousehold?: ExistingHouseholdProfile,
    askedSlot?: string,
    previousOptions: Array<{ value: string; label: string }> = [],
  ): Promise<boolean> {
    const existing = await this.loadExistingHousehold(
      householdId,
      existingHousehold,
    );
    // Options for a missing CARE_PLAN template carry unit ids as values, even
    // when a client cannot derive a specific chip slot. Prefer an exact unit
    // id over slot/label interpretation.
    const careDraft = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
    const careInput =
      typeof chip.value === 'string' ? stripOptionPrefix(chip.value) : '';
    if (careDraft && careInput.trim()) {
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === careInput);
      if (unit) {
        return this.applyCarePlanUnitChip(
          drafts,
          careDraft,
          unit.id,
          householdId,
          existing,
        );
      }
    }

    const householdDraft = drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    const rawScalar = chip.value;
    const resolved = resolveChipInput(rawScalar, chip.label, previousOptions);
    const genericSlot = [
      '',
      'clarification',
      'answer',
      'option',
      'question',
    ].includes(
      String(chip.slot ?? '')
        .trim()
        .toLowerCase(),
    );
    let slot = String(
      resolved.slot ?? (genericSlot ? (askedSlot ?? '') : chip.slot) ?? '',
    ).trim();
    if (
      slot.toLowerCase() === 'householdprofileupdate' &&
      askedSlot &&
      askedSlot !== 'householdProfileUpdate'
    ) {
      slot = askedSlot;
    }
    let value: unknown = resolved.value;
    const inferredPrefix =
      typeof value === 'string'
        ? /^([a-zA-Z][a-zA-Z0-9_]*):(.*)$/.exec(value.trim())
        : null;
    if (
      inferredPrefix?.[1] &&
      inferredPrefix[2] !== undefined &&
      !['option'].includes(inferredPrefix[1].toLowerCase())
    ) {
      slot = inferredPrefix[1];
      value = inferredPrefix[2].trim();
    } else if (typeof value === 'string' && /^option:/i.test(value)) {
      const body = value.trim().slice('option:'.length).trim();
      const index = /^\d+$/.test(body) ? Number(body) : -1;
      const option = index >= 0 ? previousOptions[index] : undefined;
      if (option) value = option.value;
      else value = body;
    }
    const slotKey = slot.toLowerCase();
    const valueText = Array.isArray(value)
      ? value.map((item) => String(item)).join(',')
      : typeof value === 'string'
        ? value
        : '';
    const labelText = chip.label ?? '';
    const isDeferChip =
      ['defer', 'later', 'skip', 'unsure'].includes(valueText.toLowerCase()) ||
      ['defer', 'later', 'skip', 'unsure', 'để sau', 'de sau'].includes(
        labelText.trim().toLowerCase(),
      ) ||
      (slotKey === 'defer' && Boolean(valueText || labelText));

    if (isDeferChip) {
      const missing = computeMissingRequired(drafts);
      const target = askedSlot ?? missing[0];
      if (!target) return false;
      const changed = markSlotDeferred(drafts, target, labelText || valueText);
      if (changed) recomputeMissingRequired(drafts, existing);
      return changed;
    }

    const locationSlot =
      slotKey === 'householdlocation' ||
      slotKey === 'location' ||
      slotKey === 'householdprovince' ||
      slotKey === 'householdcommune';
    if (locationSlot) {
      const raw = valueText.trim() || labelText.trim();
      let pair: { provinceCode: string; communeCode: string } | null = null;
      const codePair = /^([A-Za-z0-9]{1,10})\|([A-Za-z0-9]{1,10})$/.exec(raw);
      if (codePair?.[1] && codePair[2]) {
        if (await this.catalog.isLocationPairValid(codePair[1], codePair[2])) {
          pair = {
            provinceCode: codePair[1].toUpperCase(),
            communeCode: codePair[2].toUpperCase(),
          };
        }
      } else {
        pair = await this.resolveLocationFromText(raw);
        if (!pair && labelText && labelText !== raw) {
          pair = await this.resolveLocationFromText(labelText);
        }
      }
      if (!pair) return false;
      if (householdDraft) {
        const isUpdate =
          householdDraft.payload.intent === 'update_household_profile';
        if (
          isUpdate &&
          sameHouseholdValue('provinceCode', pair.provinceCode, existing) &&
          sameHouseholdValue('communeCode', pair.communeCode, existing)
        ) {
          const removedProvince = removeDraftField(
            householdDraft,
            'provinceCode',
          );
          const removedCommune = removeDraftField(
            householdDraft,
            'communeCode',
          );
          recomputeMissingRequired(drafts, existing);
          return removedProvince || removedCommune;
        }
        setProfileDraftField(
          householdDraft,
          'provinceCode',
          pair.provinceCode,
          'user_chip',
          'confirmed',
          { confidence: 1, rawValue: raw },
        );
        setProfileDraftField(
          householdDraft,
          'communeCode',
          pair.communeCode,
          'user_chip',
          'confirmed',
          { confidence: 1, rawValue: raw },
        );
        recomputeMissingRequired(drafts, existing);
        return true;
      }
      return false;
    }

    if (
      householdDraft &&
      (slotKey === 'householdgoal' ||
        slotKey === 'householdgoals' ||
        slotKey === 'goals')
    ) {
      const values = Array.isArray(value) ? value : [value];
      const goals =
        normalizeHouseholdProfilePatch({
          goals: canonicalGoalValues(values),
        }).goals ?? [];
      if (goals.length === 0) return false;
      if (
        householdDraft.payload.intent === 'update_household_profile' &&
        sameHouseholdValue('goals', goals, existing)
      ) {
        const removed = removeDraftField(householdDraft, 'goals');
        recomputeMissingRequired(drafts, existing);
        return removed;
      }
      setProfileDraftField(
        householdDraft,
        'goals',
        goals,
        'user_chip',
        'confirmed',
        { confidence: 1, rawValue: labelText || valueText },
      );
      recomputeMissingRequired(drafts, existing);
      return true;
    }
    if (
      householdDraft &&
      (slotKey === 'householdsensitivegroup' ||
        slotKey === 'householdsensitivegroups' ||
        slotKey === 'sensitivegroups')
    ) {
      const values = Array.isArray(value) ? value : [value];
      const groups =
        normalizeHouseholdProfilePatch({
          sensitiveGroups: canonicalSensitiveGroupValues(values),
        }).sensitiveGroups ?? [];
      if (groups.length === 0) return false;
      if (
        householdDraft.payload.intent === 'update_household_profile' &&
        sameHouseholdValue('sensitiveGroups', groups, existing)
      ) {
        const removed = removeDraftField(householdDraft, 'sensitiveGroups');
        recomputeMissingRequired(drafts, existing);
        return removed;
      }
      setProfileDraftField(
        householdDraft,
        'sensitiveGroups',
        groups,
        'user_chip',
        'confirmed',
        { confidence: 1, rawValue: labelText || valueText },
      );
      recomputeMissingRequired(drafts, existing);
      return true;
    }
    if (
      householdDraft &&
      (slotKey === 'householddisplayname' ||
        slotKey === 'displayname' ||
        slotKey === 'name')
    ) {
      const name = valueText.trim();
      if (!name) return false;
      if (
        householdDraft.payload.intent === 'update_household_profile' &&
        sameHouseholdValue('displayName', name, existing)
      ) {
        const removed = removeDraftField(householdDraft, 'displayName');
        recomputeMissingRequired(drafts, existing);
        return removed;
      }
      setProfileDraftField(
        householdDraft,
        'displayName',
        name,
        'user_chip',
        'confirmed',
        { confidence: 1, rawValue: labelText || name },
      );
      recomputeMissingRequired(drafts, existing);
      return true;
    }
    if (
      slotKey === 'householdlocation' ||
      slotKey === 'location' ||
      slotKey === 'provincecode' ||
      slotKey === 'communecode'
    ) {
      // Generic location slot already handled above for householdLocation; a
      // direct province/commune code edit still needs catalog validation.
      if (householdDraft && typeof value === 'string' && value.trim()) {
        if (slotKey === 'provincecode') {
          if (
            !(await this.catalog.isLocationPairValid(
              value.trim(),
              String(householdDraft.payload.communeCode ?? ''),
            ))
          ) {
            return false;
          }
          setProfileDraftField(
            householdDraft,
            'provinceCode',
            value.trim().toUpperCase(),
            'user_chip',
            'confirmed',
            { confidence: 1, rawValue: value },
          );
          recomputeMissingRequired(drafts, existing);
          return true;
        }
        if (slotKey === 'communecode') {
          if (
            !(await this.catalog.isLocationPairValid(
              String(householdDraft.payload.provinceCode ?? ''),
              value.trim(),
            ))
          ) {
            return false;
          }
          setProfileDraftField(
            householdDraft,
            'communeCode',
            value.trim().toUpperCase(),
            'user_chip',
            'confirmed',
            { confidence: 1, rawValue: value },
          );
          recomputeMissingRequired(drafts, existing);
          return true;
        }
      }
    }
    if (slotKey === 'productionscale' || slotKey === 'scale') {
      const applied = this.applyScaleToDrafts(
        drafts,
        valueText || labelText,
        'user_chip',
        labelText || valueText,
      );
      if (applied) recomputeMissingRequired(drafts, existing);
      return applied;
    }
    if (slotKey === 'productionstart' || slotKey === 'startdate') {
      const applied = this.applyStartDateFromReply(
        drafts,
        valueText || labelText,
        'user_chip',
      );
      if (applied) recomputeMissingRequired(drafts, existing);
      return applied;
    }
    if (
      slotKey === 'species' ||
      slotKey === 'specieslabel' ||
      slotKey === 'speciesid'
    ) {
      const raw = valueText.trim() || labelText.trim();
      const candidates = await this.catalog.resolveSpeciesText(raw);
      let species: SpeciesCandidate | null =
        candidates.length === 1 && !candidates[0].isGeneric
          ? candidates[0]
          : null;
      if (!species) {
        const entries = await this.catalog.resolveAlias(raw);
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
      if (!species) return false;
      const applied = this.applySpeciesToDrafts(
        drafts,
        species,
        'user_chip',
        labelText || raw,
      );
      if (applied) recomputeMissingRequired(drafts, existing);
      return applied;
    }
    if (
      householdDraft &&
      slotKey === 'householdprofileupdate' &&
      typeof value === 'string' &&
      value.trim()
    ) {
      // Selecting a field chip is a selection, not a value; the next turn
      // carries the actual field value. Do not invent one.
      return false;
    }
    if (slotKey === 'target') {
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === value);
      if (!unit) return false;
      if (careDraft) {
        return this.applyCarePlanUnitChip(
          drafts,
          careDraft,
          unit.id,
          householdId,
          existing,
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
      recomputeMissingRequired(drafts, existing);
      return true;
    }
    if (slotKey === 'product') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      const product = await this.products.findProductByKey(String(value));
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
      recomputeMissingRequired(drafts, existing);
      return true;
    }
    if (slotKey === 'appliedat') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      try {
        const parsed = parseSingleAppliedAt(String(value));
        applicationDraft.payload.appliedAt = String(value);
        applicationDraft.payload.timePrecision = parsed.timePrecision;
        applicationDraft.payload.occurredAt = parsed.appliedAt.toISOString();
        applicationDraft.fieldProvenance.push({
          path: 'appliedAt',
          value,
          source: 'user_chip',
          status: 'confirmed',
        });
        recomputeMissingRequired(drafts, existing);
        return true;
      } catch {
        return false;
      }
    }
    if (slotKey === 'outputtype') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      const output = String(value).toUpperCase();
      applicationDraft.payload.outputType = output;
      applicationDraft.fieldProvenance.push({
        path: 'outputType',
        value: output,
        source: 'user_chip',
        status: 'confirmed',
      });
      recomputeMissingRequired(drafts, existing);
      return true;
    }
    if (slotKey === 'eventtype') {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      if (!eventDraft) return false;
      eventDraft.payload.eventType = String(value);
      eventDraft.fieldProvenance.push({
        path: 'eventType',
        value,
        source: 'user_chip',
        status: 'confirmed',
      });
      recomputeMissingRequired(drafts, existing);
      return true;
    }
    return false;
  }

  private async applyCarePlanUnitChip(
    drafts: CaptureDraftInput[],
    careDraft: CaptureDraftInput,
    unitId: string,
    householdId: string,
    existing?: ExistingHouseholdProfile,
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
    recomputeMissingRequired(drafts, existing);
    return true;
  }
}
