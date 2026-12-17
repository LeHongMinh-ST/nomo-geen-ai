import { Injectable, Logger } from '@nestjs/common';
import type {
  EventLog,
  Farm,
  Prisma,
  ProductionUnit,
  Site,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/utils/uuid-v7.js';
import {
  type BundleDraft,
  type CommitBundleInput,
  type CreatedRef,
} from '../domain/farm-records.contract.js';
import {
  assertEventAllowed,
  assertSiteInput,
  assertStartDate,
  duplicateSiteError,
  findDuplicateSite,
} from '../domain/farm-records.js';

const EVENT_TYPE_MAP: Record<string, string> = {
  planting: 'PLANTING',
  watering: 'WATERING',
  weeding: 'WEEDING',
  pruning: 'PRUNING',
  manual_pest_removal: 'MANUAL_PEST_REMOVAL',
  observation: 'OBSERVATION',
};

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
    const siteDrafts = input.drafts.filter(
      (draft) => draft.entityType === 'SITE',
    );
    const unitDrafts = input.drafts.filter(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    const eventDrafts = input.drafts.filter(
      (draft) => draft.entityType === 'EVENT_LOG',
    );

    if (siteDrafts.length > 0 || unitDrafts.length > 0) {
      const farm = await this.ensureDefaultFarm(tx, input);
      for (const draft of siteDrafts) {
        const ref = await this.createSite(tx, farm, draft);
        localRefs.set(String(draft.payload.localRef ?? 'site'), ref.id);
        refs.push(ref);
      }
      for (const draft of unitDrafts) {
        const ref = await this.createProductionUnit(tx, draft, localRefs);
        localRefs.set(String(draft.payload.localRef ?? 'unit'), ref.id);
        refs.push(ref);
      }
    }

    for (const draft of eventDrafts) {
      const ref = await this.appendEventFromDraft(tx, input, draft, localRefs);
      refs.push(ref);
    }
    return refs;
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
    const farm = await tx.farm.create({
      data: {
        id: uuidv7(),
        householdId: input.householdId,
        displayName: 'Trang trại nhà',
        provinceCode: input.location.provinceCode,
        communeCode: input.location.communeCode,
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
        throw notFound('SITE_NOT_FOUND', 'Không tìm thấy khu vực để dùng lại.');
      }
      return { draftId: draft.id, entityType: 'SITE', id: existing.id };
    }

    const existingSites = await tx.site.findMany({
      where: { farmId: farm.id, status: 'ACTIVE' },
    });
    const duplicate = findDuplicateSite(
      { type: siteType, name: siteName, areaM2 },
      existingSites,
    );
    if (duplicate) {
      throw duplicateSiteError([duplicate]);
    }

    const site = await tx.site.create({
      data: {
        id: uuidv7(),
        farmId: farm.id,
        type: siteType as Site['type'],
        name: siteName,
        areaM2,
        areaPrecision: areaM2 === null ? 'APPROX' : 'EXACT',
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
      throw badRequest('SITE_REF_REQUIRED', 'Đơn vị sản xuất cần khu vực.');
    }
    const speciesLabel = String(payload.speciesLabel ?? '').trim();
    if (!speciesLabel) {
      throw badRequest('SPECIES_REQUIRED', 'Cần loài cây/vật nuôi.');
    }
    const startDate = new Date(
      typeof payload.startDate === 'string'
        ? payload.startDate
        : new Date().toISOString(),
    );
    assertStartDate(startDate);
    const unit = await tx.productionUnit.create({
      data: {
        id: uuidv7(),
        siteId,
        domain: 'CROP',
        speciesId:
          typeof payload.speciesId === 'string' ? payload.speciesId : null,
        speciesLabel,
        catalogStatus:
          payload.catalogStatus === 'UNVERIFIED' ? 'UNVERIFIED' : 'VERIFIED',
        variety:
          typeof payload.variety === 'string' ? payload.variety : undefined,
        purpose:
          typeof payload.purpose === 'string' ? payload.purpose : undefined,
        startDate,
        plantingMethod:
          typeof payload.plantingMethod === 'string'
            ? payload.plantingMethod
            : undefined,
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
        throw notFound('SITE_NOT_FOUND', 'Không tìm thấy khu vực thuộc hộ.');
      }
    }
    if (!unitId && !siteId) {
      throw badRequest(
        'EVENT_TARGET_REQUIRED',
        'Sự kiện cần gắn với khu vực hoặc đơn vị sản xuất.',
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
    const count = await this.prisma.farm.count({ where: { householdId } });
    return this.prisma.farm.create({
      data: {
        id: uuidv7(),
        householdId,
        displayName: input.displayName.trim(),
        type: input.type ?? 'GARDEN',
        provinceCode: input.provinceCode,
        communeCode: input.communeCode,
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

export type { ProductionUnit, Site };
