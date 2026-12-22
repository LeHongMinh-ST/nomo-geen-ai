import { Injectable, Logger } from '@nestjs/common';
import type {
  EventLog,
  Farm,
  Prisma,
  ProductionUnit,
  Site,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { closeCarePlan } from '../../care-planning/application/close-care-plan.js';
import {
  type BundleDraft,
  type CommitBundleInput,
  type CreatedRef,
} from '../domain/farm-records.contract.js';
import {
  assertEventAllowed,
  assertFarmLocation,
  assertSiteInput,
  assertSiteNotDuplicate,
  FARM_PROFILE_FIELDS,
  mergeProfileProvenance,
  normalizeProfilePatch,
  normalizeSitePatch,
  parseNewProductionUnitInput,
  prepareUnitUpdate,
  summarizeGardenArea,
} from '../domain/farm-records.js';
import { normalizeHarvest } from '../domain/harvest.js';

const EVENT_TYPE_MAP: Record<string, string> = {
  planting: 'PLANTING',
  watering: 'WATERING',
  weeding: 'WEEDING',
  pruning: 'PRUNING',
  manual_pest_removal: 'MANUAL_PEST_REMOVAL',
  observation: 'OBSERVATION',
  fertilizing: 'FERTILIZING',
  pesticide_application: 'PESTICIDE_APPLICATION',
  feeding: 'FEEDING',
  vaccination: 'VACCINATION',
  weighing: 'WEIGHING',
  egg_collection: 'EGG_COLLECTION',
  water_quality_check: 'WATER_QUALITY_CHECK',
  harvest: 'HARVEST',
};

/** "khoảng 10 m²" stays an estimate after it is saved. */
function areaPrecisionOf(draft: BundleDraft): 'EXACT' | 'APPROX' {
  return provenanceFromDraft(draft).some(
    (entry) => entry.path === 'areaM2' && entry.status === 'approx',
  )
    ? 'APPROX'
    : 'EXACT';
}

const UNIT_WITH_SITE = {
  site: {
    include: { units: { where: { status: 'ACTIVE' }, select: { id: true } } },
  },
} satisfies Prisma.ProductionUnitInclude;

@Injectable()
export class PrismaFarmRecordsRepository {
  private readonly logger = new Logger(PrismaFarmRecordsRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async commitBundle(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
  ): Promise<CreatedRef[]> {
    const refs: CreatedRef[] = [];
    const localRefs = new Map<string, string>();
    const profileDrafts = input.drafts.filter(
      (draft) => draft.entityType === 'FARM_PROFILE',
    );
    const siteDrafts = input.drafts.filter(
      (draft) => draft.entityType === 'SITE',
    );
    const unitDrafts = input.drafts.filter(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    const eventDrafts = input.drafts.filter(
      (draft) => draft.entityType === 'EVENT_LOG',
    );

    for (const draft of profileDrafts) {
      const ref =
        draft.operation === 'UPDATE'
          ? await this.updateFarmProfileFromDraft(tx, input, draft)
          : await this.createFarmFromDraft(tx, input, draft);
      refs.push(ref);
    }

    const needsFarm =
      siteDrafts.some((draft) => draft.operation === 'CREATE') ||
      unitDrafts.some((draft) => draft.operation === 'CREATE');
    const farm = needsFarm ? await this.ensureDefaultFarm(tx, input) : null;
    for (const draft of siteDrafts) {
      const ref =
        draft.operation === 'UPDATE'
          ? await this.updateSiteFromDraft(tx, input, draft)
          : await this.createSite(tx, farm as Farm, draft);
      localRefs.set(String(draft.payload.localRef ?? 'site'), ref.id);
      refs.push(ref);
    }
    for (const draft of unitDrafts) {
      const ref =
        draft.operation === 'UPDATE'
          ? await this.updateUnitFromDraft(tx, input, draft, localRefs)
          : await this.createProductionUnit(tx, draft, localRefs);
      localRefs.set(String(draft.payload.localRef ?? 'unit'), ref.id);
      refs.push(ref);
    }

    for (const draft of eventDrafts) {
      if (draft.operation === 'UPDATE') {
        throw badRequest(
          'UNSUPPORTED_EVENT_UPDATE',
          'Không hỗ trợ sửa trực tiếp sự kiện đã lưu.',
        );
      }
      const ref = await this.appendEventFromDraft(tx, input, draft, localRefs);
      refs.push(ref);
    }
    return refs;
  }

  private async createFarmFromDraft(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
    draft: BundleDraft,
  ): Promise<CreatedRef> {
    const patch = normalizeProfilePatch(draft.payload);
    const displayName =
      typeof patch.displayName === 'string' ? patch.displayName : '';
    if (!displayName) {
      throw badRequest('FARM_NAME_REQUIRED', 'Hồ sơ vườn cần tên vườn.');
    }
    const status = typeof patch.status === 'string' ? patch.status : 'ACTIVE';
    // Declaring a profile always requires a location, including ARCHIVED drafts.
    const location = assertFarmLocation(
      'ACTIVE',
      patch.provinceCode,
      patch.communeCode,
    );
    const count = await tx.farm.count({
      where: { householdId: input.householdId },
    });
    if (count > 0) {
      throw conflict(
        'FARM_PROFILE_ALREADY_EXISTS',
        'Hộ đã có hồ sơ vườn. Vui lòng cập nhật hồ sơ hiện có.',
      );
    }
    const nowIso = new Date().toISOString();
    const provenance = mergeProfileProvenance([], provenanceFromDraft(draft), {
      updatedAt: nowIso,
      updatedBy: input.actorId,
    });
    const farm = await tx.farm.create({
      data: {
        id: uuidv7(),
        householdId: input.householdId,
        displayName,
        type:
          typeof patch.type === 'string'
            ? (patch.type as Farm['type'])
            : 'GARDEN',
        status,
        provinceCode: location.provinceCode,
        communeCode: location.communeCode,
        isDefault: count === 0,
        areaM2: typeof patch.areaM2 === 'number' ? patch.areaM2 : null,
        purpose: typeof patch.purpose === 'string' ? patch.purpose : null,
        soilType: typeof patch.soilType === 'string' ? patch.soilType : null,
        soilNotes: typeof patch.soilNotes === 'string' ? patch.soilNotes : null,
        baselineInputNote:
          typeof patch.baselineInputNote === 'string'
            ? patch.baselineInputNote
            : null,
        expectedStartAt:
          patch.expectedStartAt instanceof Date ? patch.expectedStartAt : null,
        waterSource:
          typeof patch.waterSource === 'string' ? patch.waterSource : null,
        profileProvenance: provenance as unknown as Prisma.InputJsonValue,
        profileVersion: 1,
        updatedBy: input.actorId,
      },
    });
    return { draftId: draft.id, entityType: 'FARM_PROFILE', id: farm.id };
  }

  private async updateFarmProfileFromDraft(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
    draft: BundleDraft,
  ): Promise<CreatedRef> {
    const targetId =
      draft.targetId ??
      (typeof draft.payload.targetId === 'string'
        ? draft.payload.targetId
        : undefined);
    if (!targetId) {
      throw badRequest(
        'TARGET_REQUIRED',
        'Cần xác định hồ sơ vườn cần cập nhật.',
      );
    }
    const farm = await tx.farm.findFirst({
      where: { id: targetId, householdId: input.householdId },
    });
    if (!farm) {
      throw notFound('FARM_NOT_FOUND', 'Không tìm thấy hồ sơ vườn thuộc hộ.');
    }
    const expectedVersion =
      typeof draft.baseVersion === 'number'
        ? draft.baseVersion
        : typeof draft.payload.baseVersion === 'number'
          ? draft.payload.baseVersion
          : undefined;
    if (expectedVersion === undefined) {
      throw badRequest(
        'BASE_VERSION_REQUIRED',
        'Cần phiên bản hồ sơ để tránh ghi đè.',
      );
    }
    if (farm.profileVersion !== expectedVersion) {
      throw conflict(
        'PROFILE_VERSION_CONFLICT',
        'Hồ sơ vườn đã được cập nhật ở nơi khác.',
        {
          currentVersion: farm.profileVersion,
          expectedVersion,
        },
      );
    }
    const patch = normalizeProfilePatch(draft.payload);
    const status =
      typeof patch.status === 'string' ? patch.status : farm.status;
    const provinceCode =
      'provinceCode' in patch ? patch.provinceCode : farm.provinceCode;
    const communeCode =
      'communeCode' in patch ? patch.communeCode : farm.communeCode;
    const location = assertFarmLocation(status, provinceCode, communeCode);
    const data: Record<string, unknown> = profileDataFromPatch(patch);
    data.status = status;
    data.provinceCode = location.provinceCode;
    data.communeCode = location.communeCode;
    const changed = collectChangedFields(
      farm as unknown as Record<string, unknown>,
      data,
    );
    if (changed.length === 0) {
      return { draftId: draft.id, entityType: 'FARM_PROFILE', id: farm.id };
    }
    const changedData: Record<string, unknown> = {};
    for (const key of changed) changedData[key] = data[key];
    const nowIso = new Date().toISOString();
    const draftEntries = provenanceFromDraft(draft).filter((entry) =>
      changed.includes(entry.path),
    );
    const provenance = mergeProfileProvenance(
      farm.profileProvenance,
      draftEntries,
      { updatedAt: nowIso, updatedBy: input.actorId },
    );
    const fallbackEntries = changed
      .filter((key) => !provenance.some((entry) => entry.path === key))
      .map((key) => ({
        path: key,
        value: data[key],
        source: 'user_text',
        status: 'confirmed',
      }));
    const mergedProvenance = mergeProfileProvenance(
      provenance,
      fallbackEntries,
      { updatedAt: nowIso, updatedBy: input.actorId },
    );
    const updated = await tx.farm.updateMany({
      where: {
        id: farm.id,
        householdId: input.householdId,
        profileVersion: expectedVersion,
      },
      data: {
        ...(changedData as Prisma.FarmUpdateManyMutationInput),
        profileProvenance: mergedProvenance as unknown as Prisma.InputJsonValue,
        profileVersion: expectedVersion + 1,
        updatedBy: input.actorId,
      },
    });
    if (updated.count === 0) {
      const current = await tx.farm.findUnique({ where: { id: farm.id } });
      throw conflict(
        'PROFILE_VERSION_CONFLICT',
        'Hồ sơ vườn đã được cập nhật ở nơi khác.',
        {
          currentVersion: current?.profileVersion ?? null,
          expectedVersion,
        },
      );
    }
    return { draftId: draft.id, entityType: 'FARM_PROFILE', id: farm.id };
  }

  private async updateSiteFromDraft(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
    draft: BundleDraft,
  ): Promise<CreatedRef> {
    const targetId = draftTargetId(draft, 'site');
    if (!targetId) {
      throw badRequest(
        'TARGET_REQUIRED',
        'Cần xác định nơi trồng, nuôi cần cập nhật.',
      );
    }
    const site = await tx.site.findFirst({
      where: { id: targetId, farm: { householdId: input.householdId } },
    });
    if (!site) {
      throw notFound(
        'SITE_NOT_FOUND',
        'Không tìm thấy nơi trồng, nuôi thuộc hộ.',
      );
    }
    const raw: Record<string, unknown> = { ...draft.payload };
    if (raw.siteType !== undefined && raw.type === undefined) {
      raw.type = raw.siteType;
    }
    const patch = normalizeSitePatch(raw);
    if (Object.keys(patch).length > 0) {
      await tx.site.update({
        where: { id: site.id },
        data: patch as Prisma.SiteUpdateInput,
      });
    }
    return { draftId: draft.id, entityType: 'SITE', id: site.id };
  }

  private async updateUnitFromDraft(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
    draft: BundleDraft,
    localRefs: Map<string, string>,
  ): Promise<CreatedRef> {
    const rawUnitId =
      typeof draft.payload.unitId === 'string'
        ? draft.payload.unitId
        : undefined;
    const targetId =
      draft.targetId ??
      (rawUnitId ? (localRefs.get(rawUnitId) ?? rawUnitId) : undefined);
    if (!targetId) {
      throw badRequest(
        'TARGET_REQUIRED',
        'Cần xác định đơn vị sản xuất cần cập nhật.',
      );
    }
    const unit = await tx.productionUnit.findFirst({
      where: {
        id: targetId,
        site: { farm: { householdId: input.householdId } },
      },
      include: UNIT_WITH_SITE,
    });
    if (!unit) {
      throw notFound(
        'PRODUCTION_UNIT_NOT_FOUND',
        'Không tìm thấy đơn vị sản xuất thuộc hộ.',
      );
    }
    const patch = prepareUnitUpdate(unit, draft.payload);
    if (Object.keys(patch).length > 0) {
      await tx.productionUnit.update({
        where: { id: unit.id },
        data: patch as Prisma.ProductionUnitUpdateInput,
      });
      if (patch.status && patch.status !== 'ACTIVE') {
        await closeCarePlan(tx, unit.id);
      }
    }
    await this.syncSiteArea(tx, unit, patch.areaM2, areaPrecisionOf(draft));
    return { draftId: draft.id, entityType: 'PRODUCTION_UNIT', id: unit.id };
  }

  /** A place follows its only crop, and is never smaller than a crop in it. */
  private async syncSiteArea(
    tx: Prisma.TransactionClient,
    unit: Prisma.ProductionUnitGetPayload<{ include: typeof UNIT_WITH_SITE }>,
    areaM2: unknown,
    areaPrecision: 'EXACT' | 'APPROX',
  ): Promise<void> {
    const { site } = unit;
    if (typeof areaM2 !== 'number' || areaM2 === site.areaM2) return;
    const follows =
      site.areaM2 === null ||
      areaM2 > site.areaM2 ||
      (site.units.length === 1 && unit.areaM2 === site.areaM2);
    if (!follows) return;
    await tx.site.update({
      where: { id: site.id },
      data: { areaM2, areaPrecision },
    });
  }

  async ensureDefaultFarm(
    tx: Prisma.TransactionClient,
    input: Pick<CommitBundleInput, 'householdId' | 'location'>,
  ): Promise<Farm> {
    const existing = await tx.farm.findFirst({
      where: { householdId: input.householdId, status: 'ACTIVE' },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    if (existing) return existing;
    const location = assertFarmLocation(
      'ACTIVE',
      input.location.provinceCode,
      input.location.communeCode,
    );
    const farm = await tx.farm.create({
      data: {
        id: uuidv7(),
        householdId: input.householdId,
        displayName: 'Trang trại nhà',
        provinceCode: location.provinceCode,
        communeCode: location.communeCode,
        isDefault: true,
      },
    });
    this.logger.log(`Created default farm ${farm.id} for ${input.householdId}`);
    return farm;
  }

  private async createSite(
    tx: Prisma.TransactionClient,
    farm: Farm,
    draft: BundleDraft,
  ): Promise<CreatedRef> {
    const payload = draft.payload;
    const siteType = String(payload.siteType ?? 'LUONG');
    const siteName = String(payload.name ?? 'Luống mới');
    const areaM2 = typeof payload.areaM2 === 'number' ? payload.areaM2 : null;
    assertSiteInput({ type: siteType, name: siteName, areaM2 });

    if (typeof payload.reuseSiteId === 'string') {
      const existing = await tx.site.findFirst({
        where: { id: payload.reuseSiteId, farmId: farm.id },
      });
      if (!existing) {
        throw notFound(
          'SITE_NOT_FOUND',
          'Không tìm thấy nơi trồng, nuôi để dùng lại.',
        );
      }
      if (areaM2 !== null && areaM2 !== existing.areaM2) {
        await tx.site.update({
          where: { id: existing.id },
          data: { areaM2, areaPrecision: areaPrecisionOf(draft) },
        });
      }
      return { draftId: draft.id, entityType: 'SITE', id: existing.id };
    }

    const existingSites = await tx.site.findMany({
      where: { farmId: farm.id, status: 'ACTIVE' },
    });
    assertSiteNotDuplicate(
      { type: siteType, name: siteName, areaM2 },
      existingSites,
    );

    const site = await tx.site.create({
      data: {
        id: uuidv7(),
        farmId: farm.id,
        type: siteType as Site['type'],
        name: siteName,
        areaM2,
        areaPrecision: areaM2 === null ? 'APPROX' : areaPrecisionOf(draft),
      },
    });
    return { draftId: draft.id, entityType: 'SITE', id: site.id };
  }

  private async createProductionUnit(
    tx: Prisma.TransactionClient,
    draft: BundleDraft,
    localRefs: Map<string, string>,
  ): Promise<CreatedRef> {
    const payload = draft.payload;
    const siteRef = String(payload.siteRef ?? 'site');
    const siteId =
      localRefs.get(siteRef) ??
      (typeof payload.siteId === 'string' ? payload.siteId : undefined);
    if (!siteId) {
      throw badRequest(
        'SITE_REF_REQUIRED',
        'Đơn vị sản xuất cần nơi trồng, nuôi.',
      );
    }
    const parsed = parseNewProductionUnitInput(payload);
    // The only crop of a place takes all of it; a shared place is not split.
    const site = await tx.site.findUnique({
      where: { id: siteId },
      include: {
        units: {
          where: { status: 'ACTIVE' },
          select: { id: true, speciesId: true, startDate: true },
        },
      },
    });
    // Planting what was planned here starts that crop; it is not a second one.
    const awaited = site?.units.find(
      (unit) =>
        payload.planned !== true &&
        unit.speciesId === parsed.speciesId &&
        unit.speciesId !== null &&
        unit.startDate.getTime() > Date.now(),
    );
    if (awaited) {
      await tx.productionUnit.update({
        where: { id: awaited.id },
        data: {
          startDate: parsed.startDate,
          ...(parsed.areaM2 !== null ? { areaM2: parsed.areaM2 } : {}),
          ...(parsed.plantCount !== null
            ? { plantCount: parsed.plantCount }
            : {}),
        },
      });
      return {
        draftId: draft.id,
        entityType: 'PRODUCTION_UNIT',
        id: awaited.id,
      };
    }
    const areaM2 =
      parsed.areaM2 ?? (site?.units.length === 0 ? site.areaM2 : null);
    const unit = await tx.productionUnit.create({
      data: {
        id: uuidv7(),
        siteId,
        domain: parsed.domain,
        speciesId: parsed.speciesId,
        speciesLabel: parsed.speciesLabel,
        catalogStatus: parsed.catalogStatus,
        variety: parsed.variety,
        purpose: parsed.purpose,
        startDate: parsed.startDate,
        plantingMethod: parsed.plantingMethod,
        areaM2,
        plantCount: parsed.plantCount,
        stockCount: parsed.stockCount,
      },
    });
    return {
      draftId: draft.id,
      entityType: 'PRODUCTION_UNIT',
      id: unit.id,
    };
  }

  private async appendEventFromDraft(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
    draft: BundleDraft,
    localRefs: Map<string, string>,
  ): Promise<CreatedRef> {
    const payload = draft.payload;
    const rawType = String(payload.eventType ?? 'OBSERVATION');
    const eventType =
      EVENT_TYPE_MAP[rawType.toLowerCase()] ?? rawType.toUpperCase();
    const body =
      typeof payload.body === 'object' &&
      payload.body !== null &&
      !Array.isArray(payload.body)
        ? (payload.body as Record<string, unknown>)
        : {};
    const eventPayload: Record<string, unknown> = {
      ...body,
      ...(typeof payload.note === 'string' ? { note: payload.note } : {}),
    };
    assertEventAllowed(eventType, eventPayload);

    const unitRef =
      typeof payload.unitRef === 'string' ? payload.unitRef : null;
    const siteRef =
      typeof payload.siteRef === 'string' ? payload.siteRef : null;
    const unitId =
      (unitRef ? localRefs.get(unitRef) : undefined) ??
      (typeof payload.unitId === 'string' ? payload.unitId : undefined) ??
      null;
    const siteId =
      (siteRef ? localRefs.get(siteRef) : undefined) ??
      (typeof payload.siteId === 'string' ? payload.siteId : undefined) ??
      null;

    if (unitId) {
      const owned = await tx.productionUnit.findFirst({
        where: {
          id: unitId,
          site: { farm: { householdId: input.householdId } },
        },
      });
      if (!owned) {
        throw notFound(
          'PRODUCTION_UNIT_NOT_FOUND',
          'Không tìm thấy đơn vị sản xuất thuộc hộ.',
        );
      }
    }
    if (siteId) {
      const owned = await tx.site.findFirst({
        where: {
          id: siteId,
          farm: { householdId: input.householdId },
        },
      });
      if (!owned) {
        throw notFound(
          'SITE_NOT_FOUND',
          'Không tìm thấy nơi trồng, nuôi thuộc hộ.',
        );
      }
    }
    if (!unitId && !siteId) {
      throw badRequest(
        'EVENT_TARGET_REQUIRED',
        'Sự kiện cần gắn với nơi trồng, nuôi hoặc đơn vị sản xuất.',
      );
    }

    const occurredAt = new Date(
      typeof payload.occurredAt === 'string'
        ? payload.occurredAt
        : new Date().toISOString(),
    );
    if (Number.isNaN(occurredAt.getTime())) {
      throw badRequest('INVALID_OCCURRED_AT', 'Thời điểm không hợp lệ.');
    }
    const event = await tx.eventLog.create({
      data: {
        id: uuidv7(),
        householdId: input.householdId,
        unitId,
        siteId,
        eventType: eventType as EventLog['eventType'],
        occurredAt,
        timePrecision:
          typeof payload.timePrecision === 'string'
            ? (payload.timePrecision as EventLog['timePrecision'])
            : 'DAY',
        source: input.source,
        payload: eventPayload as Prisma.InputJsonValue,
        provenance: draft.fieldProvenance as Prisma.InputJsonValue,
        createdBy: input.actorId,
      },
    });
    return { draftId: draft.id, entityType: 'EVENT_LOG', id: event.id };
  }

  async findProfileFarm(
    householdId: string,
    farmId?: string,
  ): Promise<Farm | null> {
    if (farmId) {
      return this.prisma.farm.findFirst({
        where: { id: farmId, householdId },
      });
    }
    const active = await this.prisma.farm.findFirst({
      where: { householdId, status: 'ACTIVE' },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    if (active) return active;
    return this.prisma.farm.findFirst({
      where: { householdId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async getProfile(householdId: string) {
    const farm = await this.findProfileFarm(householdId);
    const [household, sites, care] = await Promise.all([
      this.prisma.household.findUnique({
        where: { id: householdId },
        select: { safetyProfile: true, sensitiveGroups: true },
      }),
      farm
        ? this.prisma.site.findMany({
            where: { farmId: farm.id },
            include: { units: { orderBy: { createdAt: 'asc' } } },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),
      this.prisma.eventLog.findMany({
        where: { householdId },
        orderBy: { occurredAt: 'desc' },
        take: 50,
      }),
    ]);
    return {
      farm: farm ? farmProfileView(farm) : null,
      sites,
      areaSummary: summarizeGardenArea(
        farm?.areaM2 ?? null,
        sites.filter((site) => site.status === 'ACTIVE'),
      ),
      care,
      plan: { available: false, items: [] },
      safety: {
        available: false,
        profile: safetyProfileView(household),
        items: [],
      },
    };
  }

  async patchProfile(
    householdId: string,
    actorId: string,
    input: Record<string, unknown> & { profileVersion: number },
  ) {
    const farm = await this.findProfileFarm(householdId);
    if (!farm) {
      throw notFound('FARM_NOT_FOUND', 'Không tìm thấy hồ sơ vườn.');
    }
    if (farm.profileVersion !== input.profileVersion) {
      throw conflict(
        'PROFILE_VERSION_CONFLICT',
        'Hồ sơ vườn đã được cập nhật ở nơi khác.',
        {
          currentVersion: farm.profileVersion,
          expectedVersion: input.profileVersion,
        },
      );
    }
    const patch = normalizeProfilePatch(input);
    const status =
      typeof patch.status === 'string' ? patch.status : farm.status;
    const provinceCode =
      'provinceCode' in patch ? patch.provinceCode : farm.provinceCode;
    const communeCode =
      'communeCode' in patch ? patch.communeCode : farm.communeCode;
    const location = assertFarmLocation(status, provinceCode, communeCode);
    const data: Record<string, unknown> = profileDataFromPatch(patch);
    data.status = status;
    data.provinceCode = location.provinceCode;
    data.communeCode = location.communeCode;
    const changed = collectChangedFields(
      farm as unknown as Record<string, unknown>,
      data,
    );
    if (changed.length === 0) return farmProfileView(farm);
    const changedData: Record<string, unknown> = {};
    for (const key of changed) changedData[key] = data[key];
    const source =
      typeof input.source === 'string' ? input.source : 'user_text';
    const nowIso = new Date().toISOString();
    const provenance = mergeProfileProvenance(
      farm.profileProvenance,
      changed.map((key) => ({
        path: key,
        value: data[key],
        source,
        status: 'confirmed',
      })),
      { updatedAt: nowIso, updatedBy: actorId },
    );
    const updated = await this.prisma.farm.updateMany({
      where: {
        id: farm.id,
        householdId,
        profileVersion: farm.profileVersion,
      },
      data: {
        ...(changedData as Prisma.FarmUpdateManyMutationInput),
        profileProvenance: provenance as unknown as Prisma.InputJsonValue,
        profileVersion: farm.profileVersion + 1,
        updatedBy: actorId,
      },
    });
    if (updated.count === 0) {
      const current = await this.prisma.farm.findUnique({
        where: { id: farm.id },
      });
      throw conflict(
        'PROFILE_VERSION_CONFLICT',
        'Hồ sơ vườn đã được cập nhật ở nơi khác.',
        {
          currentVersion: current?.profileVersion ?? null,
          expectedVersion: farm.profileVersion,
        },
      );
    }
    const refreshed = await this.prisma.farm.findUnique({
      where: { id: farm.id },
    });
    return farmProfileView(refreshed ?? farm);
  }

  async patchUnit(
    householdId: string,
    unitId: string,
    input: Record<string, unknown>,
  ) {
    const unit = await this.prisma.productionUnit.findFirst({
      where: { id: unitId, site: { farm: { householdId } } },
      include: UNIT_WITH_SITE,
    });
    if (!unit) {
      throw notFound(
        'PRODUCTION_UNIT_NOT_FOUND',
        'Không tìm thấy đơn vị sản xuất thuộc hộ.',
      );
    }
    const patch = prepareUnitUpdate(unit, input);
    if (Object.keys(patch).length === 0) {
      const { site: _site, ...unchanged } = unit;
      return unchanged;
    }
    return this.prisma.$transaction(async (tx) => {
      await this.syncSiteArea(tx, unit, patch.areaM2, 'EXACT');
      if (patch.status && patch.status !== 'ACTIVE') {
        await closeCarePlan(tx, unit.id);
      }
      return tx.productionUnit.update({
        where: { id: unit.id },
        data: patch as Prisma.ProductionUnitUpdateInput,
      });
    });
  }

  async patchSite(
    householdId: string,
    siteId: string,
    input: Record<string, unknown>,
  ) {
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, farm: { householdId } },
      include: { units: { where: { status: 'ACTIVE' } } },
    });
    if (!site) {
      throw notFound(
        'SITE_NOT_FOUND',
        'Không tìm thấy nơi trồng, nuôi thuộc hộ.',
      );
    }
    const patch = normalizeSitePatch(input);
    const { units, ...current } = site;
    if (Object.keys(patch).length === 0) return current;
    if (typeof patch.areaM2 === 'number') patch.areaPrecision = 'EXACT';
    return this.prisma.$transaction(async (tx) => {
      const [only] = units;
      if (
        only &&
        units.length === 1 &&
        patch.areaM2 !== undefined &&
        only.areaM2 === site.areaM2
      ) {
        await tx.productionUnit.update({
          where: { id: only.id },
          data: { areaM2: patch.areaM2 as number | null },
        });
      }
      return tx.site.update({
        where: { id: site.id },
        data: patch as Prisma.SiteUpdateInput,
      });
    });
  }

  async listFarms(householdId: string) {
    return this.prisma.farm.findMany({
      where: { householdId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async createFarm(
    householdId: string,
    input: {
      displayName: string;
      type?: 'GARDEN' | 'HOUSEHOLD' | 'OTHER';
      provinceCode?: string;
      communeCode?: string;
    },
  ) {
    const location = assertFarmLocation(
      'ACTIVE',
      input.provinceCode,
      input.communeCode,
    );
    const displayName = input.displayName.trim();
    if (!displayName) {
      throw badRequest('FARM_NAME_REQUIRED', 'Tên vườn không được rỗng.');
    }
    const count = await this.prisma.farm.count({ where: { householdId } });
    return this.prisma.farm.create({
      data: {
        id: uuidv7(),
        householdId,
        displayName,
        type: input.type ?? 'GARDEN',
        provinceCode: location.provinceCode,
        communeCode: location.communeCode,
        isDefault: count === 0,
      },
    });
  }

  listSites(householdId: string) {
    return this.prisma.site.findMany({
      where: { farm: { householdId } },
      orderBy: { createdAt: 'desc' },
    });
  }

  listUnits(householdId: string) {
    return this.prisma.productionUnit.findMany({
      where: { site: { farm: { householdId } } },
      include: { site: { select: { id: true, name: true, type: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  listEvents(
    householdId: string,
    filters: { unitId?: string; siteId?: string } = {},
  ) {
    return this.prisma.eventLog.findMany({
      where: {
        householdId,
        ...(filters.unitId ? { unitId: filters.unitId } : {}),
        ...(filters.siteId ? { siteId: filters.siteId } : {}),
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
  }

  /** Every harvest, not just the latest entries: totals must be complete. */
  listHarvestEvents(householdId: string) {
    return this.prisma.eventLog.findMany({
      where: { householdId, eventType: 'HARVEST' },
    });
  }

  async correctEvent(
    householdId: string,
    actorId: string,
    eventId: string,
    body: Record<string, unknown>,
  ) {
    const original = await this.prisma.eventLog.findFirst({
      where: { id: eventId, householdId },
    });
    if (!original) {
      throw notFound('EVENT_NOT_FOUND', 'Không tìm thấy sự kiện.');
    }
    const nextPayload = {
      ...(typeof original.payload === 'object' &&
      original.payload !== null &&
      !Array.isArray(original.payload)
        ? original.payload
        : {}),
      ...body,
      correctedFrom: original.id,
    };
    if (original.eventType === 'HARVEST') normalizeHarvest(nextPayload);
    assertEventAllowed(original.eventType, nextPayload);
    const event = await this.prisma.eventLog.create({
      data: {
        id: uuidv7(),
        householdId,
        unitId: original.unitId,
        siteId: original.siteId,
        eventType: original.eventType,
        occurredAt: original.occurredAt,
        timePrecision: original.timePrecision,
        source: 'MANUAL',
        payload: nextPayload as Prisma.InputJsonValue,
        correctsEventId: original.id,
        createdBy: actorId,
      },
    });
    return event;
  }
}

function safetyProfileView(
  household:
    | {
        safetyProfile: unknown;
        sensitiveGroups?: string[] | null;
      }
    | null
    | undefined,
): Record<string, unknown> | null {
  if (!household) return null;
  const base =
    household.safetyProfile &&
    typeof household.safetyProfile === 'object' &&
    !Array.isArray(household.safetyProfile)
      ? { ...(household.safetyProfile as Record<string, unknown>) }
      : {};
  const groups = Array.isArray(household.sensitiveGroups)
    ? household.sensitiveGroups
    : [];
  if (groups.length > 0) base.groups = groups;
  else if (Object.hasOwn(base, 'groups')) delete base.groups;
  return Object.keys(base).length > 0 ? base : null;
}

function farmProfileView(farm: Farm) {
  return {
    ...farm,
    location:
      farm.provinceCode && farm.communeCode
        ? {
            provinceCode: farm.provinceCode,
            communeCode: farm.communeCode,
          }
        : null,
  };
}

function provenanceFromDraft(draft: BundleDraft): Array<{
  path: string;
  value: unknown;
  source?: unknown;
  status?: unknown;
  confidence?: unknown;
  rawValue?: unknown;
}> {
  if (!Array.isArray(draft.fieldProvenance)) return [];
  const entries: Array<{
    path: string;
    value: unknown;
    source?: unknown;
    status?: unknown;
    confidence?: unknown;
    rawValue?: unknown;
  }> = [];
  for (const raw of draft.fieldProvenance) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
    const entry = raw as Record<string, unknown>;
    if (typeof entry.path !== 'string' || !entry.path) continue;
    entries.push({
      path: entry.path,
      value: entry.value,
      source: entry.source,
      status: entry.status,
      confidence: entry.confidence,
      rawValue: entry.rawValue,
    });
  }
  return entries;
}

function profileDataFromPatch(
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) {
    if (key === 'status' || key === 'provinceCode' || key === 'communeCode') {
      continue;
    }
    if (!(FARM_PROFILE_FIELDS as readonly string[]).includes(key)) continue;
    data[key] = patch[key];
  }
  return data;
}

function collectChangedFields(
  current: Record<string, unknown>,
  next: Record<string, unknown>,
): string[] {
  const changed: string[] = [];
  for (const [key, value] of Object.entries(next)) {
    if (!(FARM_PROFILE_FIELDS as readonly string[]).includes(key)) continue;
    const existing = current[key];
    const same =
      existing instanceof Date && value instanceof Date
        ? existing.getTime() === value.getTime()
        : existing === value;
    if (!same) changed.push(key);
  }
  return changed;
}

function draftTargetId(
  draft: BundleDraft,
  kind: 'site' | 'unit',
): string | undefined {
  if (draft.targetId) return draft.targetId;
  if (typeof draft.payload.targetId === 'string') {
    return draft.payload.targetId;
  }
  const key = kind === 'site' ? 'siteId' : 'unitId';
  return typeof draft.payload[key] === 'string'
    ? (draft.payload[key] as string)
    : undefined;
}

export type { ProductionUnit, Site };
