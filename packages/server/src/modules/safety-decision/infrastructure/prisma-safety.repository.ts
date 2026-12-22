import { Injectable } from '@nestjs/common';
import type {
  EventLog,
  Prisma,
  ProductTargetUse,
  SafetyCheck,
  SafetyWindow,
  SafetyWindowStatus,
  StandardsCriteria,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  CreateSafetyCheckInput,
  CreateSafetyWindowInput,
  HouseholdUnit,
  SafetyRepository,
  SiteScope,
  UnitScope,
} from '../domain/safety.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaSafetyRepository implements SafetyRepository {
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: Prisma.TransactionClient): Prisma.TransactionClient {
    return tx ?? (this.prisma as unknown as Prisma.TransactionClient);
  }

  findProductByKey(productKey: string, version?: number) {
    return this.prisma.product.findFirst({
      where: { productKey, ...(version !== undefined ? { version } : {}) },
      include: { targetUses: true },
      orderBy: { version: 'desc' },
    });
  }

  findStandardsCriteria(
    key: string,
    version?: number,
  ): Promise<StandardsCriteria | null> {
    if (version !== undefined) {
      return this.prisma.standardsCriteria.findUnique({
        where: { key_version: { key, version } },
      });
    }
    return this.prisma.standardsCriteria
      .findFirst({
        where: { key, status: 'APPROVED' },
        orderBy: { version: 'desc' },
      })
      .then(async (approved) => {
        if (approved) return approved;
        return this.prisma.standardsCriteria.findFirst({
          where: { key },
          orderBy: { version: 'desc' },
        });
      });
  }

  async findUnitScope(
    householdId: string,
    unitId: string,
  ): Promise<UnitScope | null> {
    const unit = await this.prisma.productionUnit.findFirst({
      where: { id: unitId, site: { farm: { householdId } } },
      include: { site: { select: { id: true, farmId: true, name: true } } },
    });
    if (!unit) return null;
    return {
      id: unit.id,
      speciesId: unit.speciesId,
      speciesLabel: unit.speciesLabel,
      domain: unit.domain,
      siteId: unit.siteId,
      site: unit.site,
    };
  }

  async findSiteScope(
    householdId: string,
    siteId: string,
  ): Promise<SiteScope | null> {
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, farm: { householdId } },
      select: { id: true, farmId: true },
    });
    return site;
  }

  async listHouseholdUnits(householdId: string): Promise<HouseholdUnit[]> {
    const units = await this.prisma.productionUnit.findMany({
      where: { site: { farm: { householdId } } },
      include: { site: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return units.map((unit) => ({
      id: unit.id,
      speciesId: unit.speciesId,
      speciesLabel: unit.speciesLabel,
      domain: unit.domain,
      siteId: unit.siteId,
      site: unit.site,
    }));
  }

  createSafetyCheck(
    input: CreateSafetyCheckInput,
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyCheck> {
    return this.db(tx).safetyCheck.create({
      data: {
        id: input.id,
        householdId: input.householdId,
        unitId: input.unitId ?? null,
        siteId: input.siteId ?? null,
        checkType: input.checkType,
        actionType: input.actionType ?? null,
        verdict: input.verdict,
        dataCompleteness: input.dataCompleteness,
        reasonCodes: input.reasonCodes,
        details: json(input.details),
        inputSnapshot: json(input.inputSnapshot),
        evidenceRefs: json(input.evidenceRefs),
        rulePackVersion: input.rulePackVersion,
        policyVersion: input.policyVersion,
        productKey: input.productKey ?? null,
        productVersion: input.productVersion ?? null,
        criteriaKey: input.criteriaKey ?? null,
        criteriaVersion: input.criteriaVersion ?? null,
        sourceEventId: input.sourceEventId ?? null,
        createdBy: input.createdBy,
        createdAt: input.createdAt ?? new Date(),
      },
    });
  }

  createSafetyWindow(
    input: CreateSafetyWindowInput,
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyWindow> {
    return this.db(tx).safetyWindow.create({
      data: {
        id: input.id,
        householdId: input.householdId,
        unitId: input.unitId,
        sourceEventId: input.sourceEventId,
        outputType: input.outputType,
        productKey: input.productKey,
        productVersion: input.productVersion,
        withholdDays: input.withholdDays,
        appliedAt: input.appliedAt,
        safeFrom: input.safeFrom,
        status: input.status ?? 'ACTIVE',
        policyVersion: input.policyVersion,
        supersedesId: input.supersedesId ?? null,
        createdAt: input.createdAt ?? new Date(),
      },
    });
  }

  private async unitIdsForSite(
    householdId: string,
    siteId: string,
  ): Promise<string[]> {
    const units = await this.prisma.productionUnit.findMany({
      where: { siteId, site: { farm: { householdId } } },
      select: { id: true },
    });
    return units.map((unit) => unit.id);
  }

  private async siteUnitIdsScope(
    householdId: string,
    filters: { unitId?: string; siteId?: string },
  ): Promise<string[] | undefined> {
    if (filters.unitId) return [filters.unitId];
    if (filters.siteId) {
      return this.unitIdsForSite(householdId, filters.siteId);
    }
    return undefined;
  }

  async listWindows(
    householdId: string,
    filters: {
      unitId?: string;
      siteId?: string;
      outputType?: SafeWindowFilters['outputType'];
    },
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyWindow[]> {
    const unitIds = await this.siteUnitIdsScope(householdId, filters);
    return this.db(tx).safetyWindow.findMany({
      where: {
        householdId,
        ...(unitIds ? { unitId: { in: unitIds } } : {}),
        ...(filters.outputType ? { outputType: filters.outputType } : {}),
      },
      orderBy: [{ safeFrom: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async expireWindows(
    householdId: string,
    now: Date,
    filters: {
      unitId?: string;
      siteId?: string;
      outputType?: SafeWindowFilters['outputType'];
    },
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const unitIds = await this.siteUnitIdsScope(householdId, filters);
    const result = await this.db(tx).safetyWindow.updateMany({
      where: {
        householdId,
        status: 'ACTIVE',
        safeFrom: { lte: now },
        ...(unitIds ? { unitId: { in: unitIds } } : {}),
        ...(filters.outputType ? { outputType: filters.outputType } : {}),
      },
      data: { status: 'EXPIRED' },
    });
    return result.count;
  }

  listEventsForScope(
    householdId: string,
    filters: { unitId?: string; siteId?: string; inputOnly?: boolean },
    tx?: Prisma.TransactionClient,
  ): Promise<EventLog[]> {
    return this.db(tx).eventLog.findMany({
      where: {
        householdId,
        ...(filters.unitId ? { unitId: filters.unitId } : {}),
        ...(filters.siteId ? { siteId: filters.siteId } : {}),
        ...(filters.inputOnly
          ? {
              eventType: { in: ['FERTILIZING', 'PESTICIDE_APPLICATION'] },
            }
          : {}),
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
  }

  findEventById(
    householdId: string,
    eventId: string,
  ): Promise<EventLog | null> {
    return this.prisma.eventLog.findFirst({
      where: { id: eventId, householdId },
    });
  }

  findCheckById(
    householdId: string,
    checkId: string,
  ): Promise<SafetyCheck | null> {
    return this.prisma.safetyCheck.findFirst({
      where: { id: checkId, householdId },
    });
  }

  listChecksBySourceEventIds(
    householdId: string,
    eventIds: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyCheck[]> {
    if (eventIds.length === 0) return Promise.resolve([]);
    return this.db(tx).safetyCheck.findMany({
      where: { householdId, sourceEventId: { in: eventIds } },
      orderBy: { createdAt: 'desc' },
    });
  }

  listWindowsBySourceEventIds(
    householdId: string,
    eventIds: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyWindow[]> {
    if (eventIds.length === 0) return Promise.resolve([]);
    return this.db(tx).safetyWindow.findMany({
      where: { householdId, sourceEventId: { in: eventIds } },
      orderBy: { createdAt: 'desc' },
    });
  }

  listLatestChecks(
    householdId: string,
    filters: {
      unitId?: string;
      siteId?: string;
      checkType?: SafetyCheck['checkType'];
      limit?: number;
    },
  ): Promise<SafetyCheck[]> {
    return this.findLatestChecks(householdId, filters);
  }

  private async findLatestChecks(
    householdId: string,
    filters: {
      unitId?: string;
      siteId?: string;
      checkType?: SafetyCheck['checkType'];
      limit?: number;
    },
  ): Promise<SafetyCheck[]> {
    const unitIds =
      filters.siteId && !filters.unitId
        ? await this.unitIdsForSite(householdId, filters.siteId)
        : undefined;
    const orScopes: Prisma.SafetyCheckWhereInput[] = [];
    if (filters.siteId && !filters.unitId) {
      if (unitIds && unitIds.length > 0) {
        orScopes.push({ unitId: { in: unitIds } });
      }
      orScopes.push({ siteId: filters.siteId });
    }
    return this.prisma.safetyCheck.findMany({
      where: {
        householdId,
        ...(filters.unitId ? { unitId: filters.unitId } : {}),
        ...(orScopes.length > 0 ? { OR: orScopes } : {}),
        ...(filters.checkType ? { checkType: filters.checkType } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: filters.limit ?? 50,
    });
  }

  listTargetUseSnapshot(productId: string): Promise<ProductTargetUse[]> {
    return this.prisma.productTargetUse.findMany({
      where: { productId },
      orderBy: { createdAt: 'asc' },
    });
  }
}

type SafeWindowFilters = { outputType?: SafetyWindow['outputType'] };

export type { SafetyWindowStatus };
