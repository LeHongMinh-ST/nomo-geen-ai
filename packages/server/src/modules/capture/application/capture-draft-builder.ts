import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';

import {
  isHouseholdGoal,
  isSensitiveGroup,
} from '../../../shared/household/household-profile.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import {
  careTaskTypesFromText,
  isEditIntent,
} from '../../../shared/text/edit-command.js';
import {
  resolveChipInput,
  stripOptionPrefix,
} from '../../../shared/text/option-input.js';
import { inferOutputTypeFromText } from '../../../shared/text/output-type.util.js';
import { plannedStartFromText } from '../../../shared/text/planned-crop.js';
import {
  extractHouseholdSlots,
  extractProfileSlots,
  parseCountFromText,
  parsePlantCountFromText,
  saidApprox,
  siteTypeFromText,
  usesRegionalAreaUnit,
} from '../../../shared/text/slot-extraction.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import {
  displayDate,
  isValidDateString,
  toVietnamDateString,
} from '../../../shared/time/vietnam-time.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import { normalizeHouseholdProfilePatch } from '../../access-household/domain/household.js';
import type { ExtractedIntent } from '../../ai-gateway/domain/ai.ports.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import {
  ReferenceCatalogService,
  type SpeciesCandidate,
} from '../../knowledge/application/reference-catalog.service.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import { parseSingleAppliedAt } from '../../safety-decision/domain/safety-time.js';
import { CARE_EVENT_TYPES } from '../domain/capture.types.js';
import {
  interpretHouseholdReply,
  refreshMissingRequired,
} from '../domain/capture-flow.js';
import { isAllowedIntent } from '../domain/draft-validator.js';
import {
  type ExistingHouseholdProfile,
  sameHouseholdValue,
} from '../domain/household-planner.js';
import type { BuildContext } from './capture-build-context.js';
import {
  applyCareTaskChoice,
  canLinkCareTasks,
  linkCareTasks,
} from './capture-care-task-link.js';
import {
  applyPlannedStart,
  applyScaleToDrafts,
  applySpeciesToDrafts,
  applyStartDateFromReply,
  slotEvidence,
  spokenArea,
} from './capture-draft-pure.js';
import {
  applyEditReply,
  buildEditDrafts,
  isEditDraft,
} from './capture-edit-draft.js';
import { buildFarmProfileDrafts } from './capture-farm-profile-draft.js';
import { applySiteChoice, linkGardenDrafts } from './capture-garden-link.js';
import {
  applyHarvestReply,
  buildHarvestDraft,
  isHarvestDraft,
} from './capture-harvest-draft.js';
import { buildHouseholdProfileDrafts } from './capture-household-profile-draft.js';
import { buildInputApplicationDraft } from './capture-input-application-draft.js';
import {
  CARE_LABEL,
  canonicalGoalValues,
  canonicalSensitiveGroupValues,
  farmNameFromReply,
  HARVEST_WARNING,
  inferOutputTypeFromDomain,
  inferProductOutputType,
  isAffirmativeReply,
  parseAppliedAtFromText,
  pastDateFromText,
  removeDraftField,
  SITE_TYPE_LABEL,
  setProfileDraftField,
  speciesCatalogStatus,
} from './capture-support.js';

export class CaptureDraftBuilder {
  constructor(
    private readonly catalog: ReferenceCatalogService,
    private readonly products: ProductCatalogService,
    private readonly carePlanning: CarePlanningService,
    private readonly records: FarmRecordsService,
    private readonly households: HouseholdService,
    private readonly safety?: SafetyDecisionService,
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

  /** Province name for units such as sào; read only when one was said. */
  private async areaRegion(
    text: string,
    householdId: string,
    existing?: ExistingHouseholdProfile,
  ): Promise<string | undefined> {
    if (!usesRegionalAreaUnit(text)) return undefined;
    const farm = await this.records.findProfileFarm(householdId);
    const code =
      farm?.provinceCode ??
      (await this.loadExistingHousehold(householdId, existing)).provinceCode;
    if (!code) return undefined;
    const provinces = await this.catalog.list('PROVINCE');
    return provinces.find(
      (entry) => entry.code?.toUpperCase() === code.trim().toUpperCase(),
    )?.name;
  }

  /** Ties the drafts to what is already recorded; call before every reply. */
  async linkGarden(
    householdId: string,
    drafts: CaptureDraftInput[],
  ): Promise<void> {
    if (drafts.some(canLinkCareTasks)) {
      linkCareTasks(drafts, await this.carePlanning.listOpenTasks(householdId));
    }
    await this.nameEventTargets(householdId, drafts);
    await this.warnEarlyHarvest(householdId, drafts);
    if (
      !drafts.some((draft) =>
        ['SITE', 'PRODUCTION_UNIT', 'FARM_PROFILE'].includes(draft.entityType),
      )
    ) {
      return;
    }
    const farm = await this.records.findProfileFarm(householdId);
    const sites = farm ? await this.records.listSites(householdId) : [];
    linkGardenDrafts(
      drafts,
      {
        areaM2: farm?.areaM2 ?? null,
        sites: sites.filter(
          (site) => site.farmId === farm?.id && site.status === 'ACTIVE',
        ),
      },
      new Date(),
    );
  }

  /** The card says "Cải ngọt - Luống A", not an id nobody can check. */
  private async nameEventTargets(
    householdId: string,
    drafts: CaptureDraftInput[],
  ): Promise<void> {
    const events = drafts.filter(
      (draft) =>
        draft.entityType === 'EVENT_LOG' &&
        typeof draft.payload.unitId === 'string',
    );
    if (events.length === 0) return;
    const units = await this.loadUnits(householdId);
    for (const { payload } of events) {
      const unit = units.find((item) => item.id === payload.unitId);
      if (unit) payload.unitLabel = `${unit.speciesLabel} - ${unit.site.name}`;
    }
  }

  /** Says it before saving, so nobody eats or sells too early by mistake. */
  private async warnEarlyHarvest(
    householdId: string,
    drafts: CaptureDraftInput[],
  ): Promise<void> {
    for (const draft of drafts.filter(isHarvestDraft)) {
      draft.warnings = draft.warnings.filter(
        (warning) => !warning.startsWith(HARVEST_WARNING),
      );
      const { unitId, outputType, occurredAt, timePrecision } = draft.payload;
      if (typeof unitId !== 'string' || !this.safety) continue;
      const status = await this.safety.harvestStatus(householdId, {
        unitId,
        ...(typeof outputType === 'string' ? { outputType } : {}),
        harvestedAt: new Date(String(occurredAt)),
        dayOnly: timePrecision !== 'EXACT',
      });
      if (status.verdict !== 'C') continue;
      const until = status.safeFrom
        ? ` (đến ${displayDate(toVietnamDateString(status.safeFrom))})`
        : '';
      draft.warnings.push(
        `${HARVEST_WARNING}${until}. Mình vẫn ghi nhật ký, nhưng chưa nên ăn hoặc bán đợt này.`,
      );
    }
  }

  private async loadUnits(householdId: string) {
    const units = await this.records.listUnits(householdId);
    return units.map((unit) => ({
      id: unit.id,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      domain: unit.domain,
      status: unit.status,
      site: {
        id: unit.site.id,
        name: unit.site.name,
        type: unit.site.type,
      },
    }));
  }

  async buildDrafts(ctx: BuildContext): Promise<CaptureDraftInput[]> {
    const areaRegion = await this.areaRegion(
      ctx.text,
      ctx.householdId,
      ctx.existingHousehold,
    );
    if (isEditIntent(ctx.intent)) {
      return buildEditDrafts(ctx.intent, {
        text: ctx.text,
        source: ctx.source,
        units: ctx.units,
        tasks: await this.carePlanning.listOpenTasks(ctx.householdId),
        today: this.carePlanning.todayDate(),
        ...(typeof ctx.sessionContext.unitId === 'string'
          ? { contextUnitId: ctx.sessionContext.unitId }
          : {}),
        slots: ctx.item.slots ?? {},
        ...(areaRegion ? { areaRegion } : {}),
      });
    }
    if (ctx.intent === 'record_input_application') {
      return buildInputApplicationDraft(ctx, this.products);
    }
    if (ctx.intent === 'record_harvest') return buildHarvestDraft(ctx);
    if (
      ctx.intent === 'declare_farm_profile' ||
      ctx.intent === 'update_farm_profile'
    ) {
      return buildFarmProfileDrafts(ctx, {
        records: this.records,
        ...(areaRegion ? { areaRegion } : {}),
        resolveLocation: (text) => this.resolveLocationFromText(text),
      });
    }
    if (
      ctx.intent === 'onboarding_conversation' ||
      ctx.intent === 'update_household_profile'
    ) {
      return buildHouseholdProfileDrafts(ctx, {
        loadExistingHousehold: (householdId) =>
          this.loadExistingHousehold(householdId),
        resolveLocationFromText: (text) => this.resolveLocationFromText(text),
        buildDrafts: (nestedCtx) => this.buildDrafts(nestedCtx),
      });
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
      const planned = slots.planned === true;
      const catalogSpecies =
        speciesMatches.length === 1 && (planned || !speciesMatches[0].isGeneric)
          ? speciesMatches[0]
          : null;
      // "rau cải" chỉ là tên nhóm: để trống loài để hỏi lại, không lưu đại.
      // Cây mới dự định trồng thì chưa cần chọn giống, giữ đúng lời kể.
      const onlyGroupName =
        !planned && speciesMatches.length === 1 && speciesMatches[0].isGeneric;
      const speciesLabel = onlyGroupName
        ? ''
        : (catalogSpecies?.name ?? rawLabel);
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
      const siteTypeRaw = Object.hasOwn(
        SITE_TYPE_LABEL,
        siteTypeSlot.toUpperCase(),
      )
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
          (typeof slots.startDate === 'string' &&
          isValidDateString(slots.startDate)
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
          confidence:
            slotEvidence(ctx.item, 'areaM2').confidence ?? ctx.confidence,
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

    const eventTypeRaw = slots.eventType;
    const spokenType = careEventTypeOf(ctx.item.rawQuote?.trim() || ctx.text);
    const slotType =
      typeof eventTypeRaw === 'string' ? eventTypeRaw.toLowerCase() : '';
    const eventType = isCareEventType(slotType) ? slotType : spokenType;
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
    refreshMissingRequired(drafts);
    return drafts;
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
    if (applySiteChoice(drafts, text)) return true;
    if (applyCareTaskChoice(drafts, text, toVietnamDateString())) return true;
    if (applyHarvestReply(drafts, text, source, units)) return true;
    const areaRegion = householdId
      ? await this.areaRegion(text, householdId, existingHousehold)
      : undefined;
    const missing = refreshMissingRequired(drafts);
    let changed = false;
    const others = drafts.filter((draft) => !isEditDraft(draft));
    if (
      householdId &&
      others.length > 0 &&
      others.length < drafts.length &&
      drafts.every((draft) => !isEditDraft(draft) || isComplete(draft))
    ) {
      // The edit is settled; the question on screen is about the other work.
      return this.applyClarificationReply(
        others,
        text,
        source,
        units,
        extractedItems,
        householdId,
        previousOptions,
        existingHousehold,
        askedSlot,
      );
    }
    if (householdId && drafts.some(isEditDraft)) {
      // With nothing left to ask, a sentence about other work starts a new draft.
      if (
        missing.length === 0 &&
        extractedItems.some(
          (item) => isAllowedIntent(item.intent) && !isEditIntent(item.intent),
        )
      ) {
        return false;
      }
      const chosen = previousOptions.find((option) => option.label === text);
      const applied = applyEditReply(drafts, {
        text: missing.includes('careTask') && chosen ? chosen.value : text,
        source,
        units,
        tasks: await this.carePlanning.listOpenTasks(householdId),
        today: this.carePlanning.todayDate(),
        ...(areaRegion ? { areaRegion } : {}),
      });
      refreshMissingRequired(drafts);
      return applied;
    }
    const existing = householdId
      ? await this.loadExistingHousehold(householdId, existingHousehold)
      : existingHousehold;
    const correctionMatch = /\b(?:mà|ma)\s+(?:là|la)\s+(.+)$/i.exec(text);
    const correctedText = correctionMatch?.[1]?.trim() || text;
    if (
      missing.includes('plannedStart') &&
      applyPlannedStart(drafts, plannedStartFromText(text), source, text)
    ) {
      changed = true;
    }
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
        applySpeciesToDrafts(drafts, species, source, cleaned || text)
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
          interpretHouseholdReply({ text: cleanedText, classifyOnly: true })
            .kind !== 'DEFER'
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
        applyScaleToDrafts(
          drafts,
          stripOptionPrefix(
            correctedText !== text ? correctedText : cleanedText,
          ),
          source,
          text,
          areaRegion,
        )
      ) {
        changed = true;
      }
    } else if (
      (askedSlot === 'productionScale' ||
        /\b(?:khong phai|ma la|doi thanh)\b/.test(normalizeText(text))) &&
      applyScaleToDrafts(
        drafts,
        stripOptionPrefix(correctedText !== text ? correctedText : text),
        source,
        text,
        areaRegion,
      )
    ) {
      changed = true;
    }
    if (
      askedSlot === 'productionStart' &&
      applyStartDateFromReply(drafts, stripOptionPrefix(text), source)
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
      if (
        !missing.includes('profileUpdate') &&
        (await this.addToldProfileFacts(
          profileDraft,
          text,
          source,
          extractedItems,
        ))
      ) {
        changed = true;
      }
      if (missing.includes('profileUpdate')) {
        const slotsFromExtraction: Record<string, unknown> = {};
        for (const item of extractedItems) {
          if (!item.slots) continue;
          Object.assign(slotsFromExtraction, item.slots);
        }
        const parsed = extractProfileSlots(text, areaRegion).slots;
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
      refreshMissingRequired(drafts, existing);
    }
    return changed;
  }

  /** Soil, past inputs, start date… told while another question was open. */
  private async addToldProfileFacts(
    draft: CaptureDraftInput,
    text: string,
    source: FieldProvenance['source'],
    items: ExtractedIntent[],
  ): Promise<boolean> {
    const [told] = await buildFarmProfileDrafts(
      {
        text,
        item: {
          intent: 'update_farm_profile',
          confidence: 1,
          slots: Object.assign(
            {},
            ...items
              .filter((item) => item.intent.endsWith('_farm_profile'))
              .map((item) => item.slots ?? {}),
          ),
        },
        intent: 'update_farm_profile',
        source,
        confidence: 1,
        sessionContext: {},
        householdId: '',
        units: [],
      } as unknown as BuildContext,
      {
        records: { findProfileFarm: async () => null },
        resolveLocation: async () => null,
      },
    );
    let changed = false;
    for (const field of [
      'soilType',
      'soilNotes',
      'baselineInputNote',
      'waterSource',
      'expectedStartAt',
    ]) {
      const value = told?.payload[field];
      if (value === undefined || draft.payload[field] !== undefined) continue;
      setProfileDraftField(draft, field, value, source, 'auto');
      changed = true;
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
    if (applySiteChoice(drafts, String(chip.value ?? ''), chip.label)) {
      return true;
    }
    const chipText = stripOptionPrefix(String(chip.value ?? ''));
    if (
      applyCareTaskChoice(drafts, chipText, toVietnamDateString()) ||
      (drafts.some(isHarvestDraft) &&
        applyHarvestReply(
          drafts,
          chipText,
          'user_chip',
          await this.loadUnits(householdId),
        ))
    ) {
      return true;
    }
    const others = drafts.filter((draft) => !isEditDraft(draft));
    if (
      others.length > 0 &&
      others.length < drafts.length &&
      drafts.every((draft) => !isEditDraft(draft) || isComplete(draft))
    ) {
      return this.applyChip(
        others,
        chip,
        householdId,
        existingHousehold,
        askedSlot,
        previousOptions,
      );
    }
    if (drafts.some(isEditDraft)) {
      const value = stripOptionPrefix(String(chip.value ?? ''));
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === value);
      return applyEditReply(drafts, {
        text: unit
          ? `${unit.speciesLabel} - ${unit.site.name}`
          : value || (chip.label ?? ''),
        source: 'user_chip',
        units,
        tasks: await this.carePlanning.listOpenTasks(householdId),
        today: this.carePlanning.todayDate(),
      });
    }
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
      return interpretHouseholdReply({
        defer: true,
        drafts,
        existingHousehold: existing,
        askedSlot,
        text: labelText || valueText,
      }).changed;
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
          refreshMissingRequired(drafts, existing);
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
        refreshMissingRequired(drafts, existing);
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
        refreshMissingRequired(drafts, existing);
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
      refreshMissingRequired(drafts, existing);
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
        refreshMissingRequired(drafts, existing);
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
      refreshMissingRequired(drafts, existing);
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
        refreshMissingRequired(drafts, existing);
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
      refreshMissingRequired(drafts, existing);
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
          refreshMissingRequired(drafts, existing);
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
          refreshMissingRequired(drafts, existing);
          return true;
        }
      }
    }
    if (slotKey === 'productionscale' || slotKey === 'scale') {
      const applied = applyScaleToDrafts(
        drafts,
        valueText || labelText,
        'user_chip',
        labelText || valueText,
        await this.areaRegion(valueText || labelText, householdId, existing),
      );
      if (applied) refreshMissingRequired(drafts, existing);
      return applied;
    }
    if (slotKey === 'productionstart' || slotKey === 'startdate') {
      const applied = applyStartDateFromReply(
        drafts,
        valueText || labelText,
        'user_chip',
      );
      if (applied) refreshMissingRequired(drafts, existing);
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
      const applied = applySpeciesToDrafts(
        drafts,
        species,
        'user_chip',
        labelText || raw,
      );
      if (applied) refreshMissingRequired(drafts, existing);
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
      refreshMissingRequired(drafts, existing);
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
      refreshMissingRequired(drafts, existing);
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
        refreshMissingRequired(drafts, existing);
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
      refreshMissingRequired(drafts, existing);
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
      refreshMissingRequired(drafts, existing);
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
    refreshMissingRequired(drafts, existing);
    return true;
  }
}

function isCareEventType(value: string): boolean {
  return (CARE_EVENT_TYPES as readonly string[]).includes(value);
}

/** The journal type a sentence names, or '' so that it gets asked about. */
function careEventTypeOf(text: string): string {
  const types = careTaskTypesFromText(text)
    .map((type) => (type === 'check' ? 'observation' : type))
    .filter(isCareEventType);
  // "kiểm tra nước" also says "kiểm tra"; the more specific one is last.
  return types.at(-1) ?? '';
}

function isComplete(draft: CaptureDraftInput): boolean {
  return refreshMissingRequired([draft]).length === 0;
}
