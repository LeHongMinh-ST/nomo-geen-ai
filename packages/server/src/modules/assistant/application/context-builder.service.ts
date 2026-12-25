import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import {
  type CarePlanContext,
  CONTEXT_LIMITS,
  type ContextEvent,
  type ContextFarm,
  type ContextRef,
  type ContextSite,
  type ContextSnapshot,
  type ContextUnit,
  type ContextWeather,
  type ContextWeatherAlert,
  type SafetyContextSnapshot,
} from '../../../shared/context/context-snapshot.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { notFound } from '../../../shared/errors/domain-error.js';
import {
  SAFETY_DECISION_PORT,
  type SafetyDecisionPort,
} from '../../safety-decision/domain/safety-decision.port.js';
import { alertAppliesToLocation } from '../../weather/domain/weather.js';
import { evaluateWeatherImpact } from '../../weather/domain/weather-impact.js';
import {
  CARE_PLANNING_PORT,
  type CarePlanningPort,
} from '../domain/care-planning.port.js';

export const CONTEXT_VERSION = 'context.v1';

export interface ContextBuilderInput {
  farmId?: string;
  siteId?: string;
  unitId?: string;
  speciesId?: string;
  screen?: string;
}

export interface ContextBuildResult {
  snapshot: ContextSnapshot;
  requestedUnitId?: string;
  requestedSiteId?: string;
}

@Injectable()
export class ContextBuilder {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CARE_PLANNING_PORT)
    private readonly carePlanning: CarePlanningPort,
    @Inject(SAFETY_DECISION_PORT)
    private readonly safetyDecision: SafetyDecisionPort,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async build(
    householdId: string,
    input: ContextBuilderInput = {},
  ): Promise<ContextSnapshot> {
    return (await this.buildWithRefs(householdId, input)).snapshot;
  }

  async buildWithRefs(
    householdId: string,
    input: ContextBuilderInput = {},
  ): Promise<ContextBuildResult> {
    const household = await this.prisma.household.findUnique({
      where: { id: householdId },
      select: {
        id: true,
        displayName: true,
        provinceCode: true,
        communeCode: true,
        goals: true,
        sensitiveGroups: true,
      },
    });
    if (!household) {
      throw notFound('HOUSEHOLD_NOT_FOUND', 'Không tìm thấy hộ.');
    }
    const now = this.clock.now();
    const refs: ContextRef[] = [{ type: 'HOUSEHOLD', id: household.id }];

    const farmRows = await this.prisma.farm.findMany({
      where: { householdId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      take: CONTEXT_LIMITS.maxSites,
    });
    const farmRow = input.farmId
      ? (farmRows.find((row) => row.id === input.farmId) ?? farmRows[0])
      : farmRows[0];
    const farm: ContextFarm | null = farmRow
      ? {
          id: farmRow.id,
          displayName: farmRow.displayName,
          type: farmRow.type,
          status: farmRow.status,
          isDefault: farmRow.isDefault,
          provinceCode: farmRow.provinceCode,
          communeCode: farmRow.communeCode,
          areaM2: farmRow.areaM2,
          purpose: farmRow.purpose,
          soilType: farmRow.soilType,
          soilNotes: farmRow.soilNotes?.slice(0, 300) ?? null,
          baselineInputNote: farmRow.baselineInputNote?.slice(0, 300) ?? null,
          expectedStartAt: farmRow.expectedStartAt?.toISOString() ?? null,
          waterSource: farmRow.waterSource,
          profileVersion: farmRow.profileVersion,
        }
      : null;
    if (farm) {
      refs.push({
        type: 'FARM',
        id: farm.id,
        version: farm.profileVersion ?? undefined,
      });
    }

    const siteRows = await this.prisma.site.findMany({
      where: {
        farm: { householdId },
        ...(farm ? { farmId: farm.id } : {}),
        ...(input.siteId ? { id: input.siteId } : {}),
      },
      orderBy: { createdAt: 'asc' },
      take: CONTEXT_LIMITS.maxSites,
    });
    const sitesOwned = await this.prisma.site.findMany({
      where: { farm: { householdId } },
      select: { id: true, farmId: true },
      take: CONTEXT_LIMITS.maxSites,
    });
    const ownedSiteIds = new Set(sitesOwned.map((site) => site.id));
    const siteRowsEffective =
      input.siteId && !ownedSiteIds.has(input.siteId)
        ? sitesOwned.length > 0
          ? await this.prisma.site.findMany({
              where: { farm: { householdId } },
              orderBy: { createdAt: 'asc' },
              take: CONTEXT_LIMITS.maxSites,
            })
          : []
        : siteRows;
    const sites: ContextSite[] = siteRowsEffective.map((site) => ({
      id: site.id,
      farmId: site.farmId,
      name: site.name,
      type: site.type,
      areaM2: site.areaM2,
      status: site.status,
    }));
    for (const site of sites) refs.push({ type: 'SITE', id: site.id });

    const unitRows = await this.prisma.productionUnit.findMany({
      where: {
        site: { farm: { householdId } },
        ...(sites.length > 0 ? { siteId: { in: sites.map((s) => s.id) } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: CONTEXT_LIMITS.maxUnits,
    });
    const ownedUnitIds = new Set(
      (
        await this.prisma.productionUnit.findMany({
          where: { site: { farm: { householdId } } },
          select: { id: true },
          take: CONTEXT_LIMITS.maxUnits,
        })
      ).map((unit) => unit.id),
    );
    const units: ContextUnit[] = unitRows.map((unit) => ({
      id: unit.id,
      siteId: unit.siteId,
      speciesId: unit.speciesId,
      speciesLabel: unit.speciesLabel,
      catalogStatus: unit.catalogStatus,
      variety: unit.variety,
      startDate: unit.startDate.toISOString(),
      status: unit.status,
      areaM2: unit.areaM2,
      plantCount: unit.plantCount,
      stockCount: unit.stockCount,
    }));
    for (const unit of units)
      refs.push({ type: 'PRODUCTION_UNIT', id: unit.id });

    const requestedUnitId =
      input.unitId && ownedUnitIds.has(input.unitId) ? input.unitId : undefined;
    const requestedSiteId =
      input.siteId && ownedSiteIds.has(input.siteId) ? input.siteId : undefined;

    const windowStart = new Date(
      now.getTime() - CONTEXT_LIMITS.eventWindowDays * 24 * 60 * 60 * 1000,
    );
    const eventRows = await this.prisma.eventLog.findMany({
      where: {
        householdId,
        occurredAt: { gte: windowStart },
        ...(requestedUnitId ? { unitId: requestedUnitId } : {}),
        ...(!requestedUnitId && requestedSiteId
          ? { siteId: requestedSiteId }
          : {}),
      },
      orderBy: { occurredAt: 'desc' },
      take: CONTEXT_LIMITS.maxEventsTotal * CONTEXT_LIMITS.maxEventsPerUnit,
    });
    const perUnitCount = new Map<string, number>();
    const events: ContextEvent[] = [];
    let truncated = false;
    for (const row of eventRows) {
      if (events.length >= CONTEXT_LIMITS.maxEventsTotal) {
        truncated = true;
        break;
      }
      const key = row.unitId ?? row.siteId ?? 'household';
      const count = perUnitCount.get(key) ?? 0;
      if (count >= CONTEXT_LIMITS.maxEventsPerUnit) {
        truncated = true;
        continue;
      }
      perUnitCount.set(key, count + 1);
      const payload = asRecord(row.payload);
      const note =
        typeof payload.note === 'string'
          ? payload.note.slice(0, 160)
          : undefined;
      events.push({
        id: row.id,
        unitId: row.unitId,
        siteId: row.siteId,
        eventType: row.eventType,
        occurredAt: row.occurredAt.toISOString(),
        timePrecision: row.timePrecision,
        source: row.source,
        ...(note ? { note } : {}),
      });
      refs.push({ type: 'EVENT_LOG', id: row.id });
    }

    const weather = await this.loadWeather(
      household.provinceCode,
      household.communeCode,
      now,
      unitRows.filter((unit) => unit.status === 'ACTIVE'),
    );
    if (weather.snapshotId) {
      refs.push({ type: 'WEATHER_SNAPSHOT', id: weather.snapshotId });
    }
    for (const alert of weather.alerts) {
      refs.push({ type: 'WEATHER_ALERT', id: alert.id });
    }

    const unitIds = units.map((unit) => unit.id);
    const carePlan = await this.loadCarePlan(householdId, unitIds);
    if (carePlan.activePlan) {
      refs.push({
        type: 'CARE_PLAN',
        id: carePlan.activePlan.id,
        version: carePlan.activePlan.templateVersion ?? undefined,
      });
    }
    for (const task of carePlan.upcomingTasks) {
      refs.push({ type: 'CARE_TASK', id: task.id });
    }

    const safety = await this.loadSafety(householdId, unitIds);
    for (const window of safety.windows) {
      refs.push({ type: 'SAFETY_WINDOW', id: window.id });
    }
    if (safety.latestCheck) {
      refs.push({ type: 'SAFETY_CHECK', id: safety.latestCheck.id });
    }

    if (units.length >= CONTEXT_LIMITS.maxUnits) truncated = true;
    if (sites.length >= CONTEXT_LIMITS.maxSites) truncated = true;
    if (weather.alerts.length >= CONTEXT_LIMITS.maxWeatherAlerts) {
      truncated = true;
    }

    const snapshot = this.buildSnapshot({
      builtAt: now.toISOString(),
      household: {
        householdId: household.id,
        displayName: household.displayName,
        provinceCode: household.provinceCode,
        communeCode: household.communeCode,
        goals: Array.isArray(household.goals) ? household.goals : [],
        sensitiveGroups: Array.isArray(household.sensitiveGroups)
          ? household.sensitiveGroups
          : [],
      },
      farm,
      sites,
      units,
      events,
      carePlan,
      weather,
      safety,
      refs,
      truncated,
    });
    return {
      snapshot: this.enforceBudget(snapshot),
      requestedUnitId,
      requestedSiteId,
    };
  }

  private async loadWeather(
    provinceCode: string,
    communeCode: string,
    now: Date,
    activeUnits: Array<{
      id: string;
      domain: string | null;
      speciesId: string | null;
      speciesLabel: string;
      status: string;
      startDate: Date;
    }>,
  ): Promise<ContextWeather> {
    const province = provinceCode.toUpperCase();
    const commune = communeCode.toUpperCase();
    const snapshot = await this.prisma.weatherSnapshot.findFirst({
      where: {
        provinceCode: province,
        communeCode: commune,
        latitude: null,
        longitude: null,
        validUntil: { gt: now },
      },
      orderBy: { fetchedAt: 'desc' },
    });
    const alertRows = await this.prisma.weatherAlert.findMany({
      where: {
        status: 'ACTIVE',
        validFrom: { lte: now },
        validTo: { gt: now },
        OR: [
          { provinceCodes: { equals: [] } },
          { provinceCodes: { array_contains: [province] } },
          { communeCodes: { array_contains: [commune] } },
        ],
      },
      orderBy: [{ severity: 'desc' }, { validTo: 'asc' }],
      take: CONTEXT_LIMITS.maxWeatherAlerts * 4,
    });
    const alerts: ContextWeatherAlert[] = alertRows
      .filter((alert) => alertAppliesToLocation(alert, province, commune))
      .slice(0, CONTEXT_LIMITS.maxWeatherAlerts)
      .map((alert) => ({
        id: alert.id,
        type: alert.type,
        severity: alert.severity,
        title: alert.title,
        validUntil: alert.validTo.toISOString(),
      }));
    const impact = evaluateWeatherImpact({
      now,
      snapshot,
      alerts: alertRows.filter((alert) =>
        alertAppliesToLocation(alert, province, commune),
      ),
      units: activeUnits,
    });
    const impactSummary = {
      impactPolicyVersion: impact.policyVersion,
      affectedUnitIds: impact.affectedUnitIds,
      impacts: impact.impacts.map((item) => ({
        code: item.code,
        severity: item.severity,
        signal: item.signal,
        unitId: item.unitId,
        description: item.description,
        recommendation: item.recommendation,
        action: item.action,
        policyVersion: item.policyVersion,
      })),
    };
    if (!snapshot) {
      return {
        available: false,
        reason: 'WEATHER_SNAPSHOT_UNAVAILABLE',
        alerts,
        ...impactSummary,
      };
    }
    return {
      available: true,
      snapshotId: snapshot.id,
      observedAt: snapshot.observedAt.toISOString(),
      validFrom: snapshot.validFrom.toISOString(),
      validUntil: snapshot.validUntil.toISOString(),
      current: asRecord(snapshot.current),
      source: snapshot.source,
      alerts,
      ...impactSummary,
    };
  }

  private async loadCarePlan(
    householdId: string,
    unitIds: string[],
  ): Promise<CarePlanContext> {
    try {
      return await this.carePlanning.getActivePlanContext(householdId, unitIds);
    } catch {
      return {
        available: false,
        reason: 'CARE_PLANNING_UNAVAILABLE',
        policyVersion: 'care.not-available.v1',
        activePlan: null,
        upcomingTasks: [],
      };
    }
  }

  private async loadSafety(
    householdId: string,
    unitIds: string[],
  ): Promise<SafetyContextSnapshot> {
    try {
      return await this.safetyDecision.getLatestSafetyState(
        householdId,
        unitIds,
      );
    } catch {
      return {
        available: false,
        reason: 'SAFETY_MODULE_UNAVAILABLE',
        policyVersion: 'safety.not-available.v1',
        windows: [],
        latestCheck: null,
      };
    }
  }

  private buildSnapshot(input: {
    builtAt: string;
    household: ContextSnapshot['household'];
    farm: ContextFarm | null;
    sites: ContextSite[];
    units: ContextUnit[];
    events: ContextEvent[];
    carePlan: CarePlanContext;
    weather: ContextWeather;
    safety: SafetyContextSnapshot;
    refs: ContextRef[];
    truncated: boolean;
  }): ContextSnapshot {
    const body = {
      version: CONTEXT_VERSION,
      builtAt: input.builtAt,
      household: input.household,
      farm: input.farm,
      sites: input.sites,
      units: input.units,
      events: input.events,
      carePlan: input.carePlan,
      weather: input.weather,
      safety: input.safety,
      refs: input.refs,
      limits: {
        maxSites: CONTEXT_LIMITS.maxSites,
        maxUnits: CONTEXT_LIMITS.maxUnits,
        maxEventsPerUnit: CONTEXT_LIMITS.maxEventsPerUnit,
        maxEventsTotal: CONTEXT_LIMITS.maxEventsTotal,
        eventWindowDays: CONTEXT_LIMITS.eventWindowDays,
        maxWeatherAlerts: CONTEXT_LIMITS.maxWeatherAlerts,
        maxChars: CONTEXT_LIMITS.maxChars,
        maxEstimatedTokens: CONTEXT_LIMITS.maxEstimatedTokens,
        truncated: input.truncated,
      },
    };
    const chars = JSON.stringify(body).length;
    return {
      ...body,
      size: {
        chars,
        estimatedTokens: Math.ceil(chars / CONTEXT_LIMITS.charsPerToken),
        truncated: input.truncated,
      },
    };
  }

  private enforceBudget(snapshot: ContextSnapshot): ContextSnapshot {
    let truncated = snapshot.limits.truncated;
    const events = [...snapshot.events];
    const refs = [...snapshot.refs];
    let current: ContextSnapshot = {
      ...snapshot,
      events,
      refs,
      limits: { ...snapshot.limits, truncated },
      size: { ...snapshot.size, truncated },
    };
    while (
      (JSON.stringify(current).length > CONTEXT_LIMITS.maxChars ||
        Math.ceil(
          JSON.stringify(current).length / CONTEXT_LIMITS.charsPerToken,
        ) > CONTEXT_LIMITS.maxEstimatedTokens) &&
      current.events.length > 0
    ) {
      const removed = current.events.pop();
      truncated = true;
      if (removed) {
        const index = current.refs.findIndex(
          (ref) => ref.type === 'EVENT_LOG' && ref.id === removed.id,
        );
        if (index >= 0) current.refs.splice(index, 1);
      }
      const chars = JSON.stringify({ ...current, size: undefined }).length;
      current = {
        ...current,
        limits: { ...current.limits, truncated },
        size: {
          chars,
          estimatedTokens: Math.ceil(chars / CONTEXT_LIMITS.charsPerToken),
          truncated,
        },
      };
    }
    const overBudget = (value: ContextSnapshot) => {
      const length = JSON.stringify({ ...value, size: undefined }).length;
      return (
        length > CONTEXT_LIMITS.maxChars ||
        Math.ceil(length / CONTEXT_LIMITS.charsPerToken) >
          CONTEXT_LIMITS.maxEstimatedTokens
      );
    };
    if (overBudget(current) && current.weather.alerts.length > 0) {
      truncated = true;
      current = {
        ...current,
        weather: { ...current.weather, alerts: [] },
        refs: current.refs.filter((ref) => ref.type !== 'WEATHER_ALERT'),
        limits: { ...current.limits, truncated },
      };
    }
    if (
      overBudget(current) &&
      current.weather.impacts &&
      current.weather.impacts.length > 0
    ) {
      truncated = true;
      current = {
        ...current,
        weather: { ...current.weather, impacts: [], affectedUnitIds: [] },
        limits: { ...current.limits, truncated },
      };
    }
    if (overBudget(current) && current.weather.current) {
      truncated = true;
      const serialized = JSON.stringify(current.weather.current);
      current = {
        ...current,
        weather: {
          ...current.weather,
          current: { truncatedPreview: serialized.slice(0, 600) },
        },
        limits: { ...current.limits, truncated },
      };
    }
    while (overBudget(current) && current.carePlan.upcomingTasks.length > 0) {
      truncated = true;
      const removed = current.carePlan.upcomingTasks.pop();
      current = {
        ...current,
        refs: removed
          ? current.refs.filter(
              (ref) => !(ref.type === 'CARE_TASK' && ref.id === removed.id),
            )
          : current.refs,
        limits: { ...current.limits, truncated },
      };
    }
    if (overBudget(current)) {
      truncated = true;
      current = {
        ...current,
        carePlan: {
          available: false,
          reason: 'BUDGET_EXCEEDED',
          policyVersion: current.carePlan.policyVersion,
          activePlan: null,
          upcomingTasks: [],
        },
        refs: current.refs.filter(
          (ref) => ref.type !== 'CARE_PLAN' && ref.type !== 'CARE_TASK',
        ),
        limits: { ...current.limits, truncated },
      };
    }
    while (overBudget(current) && current.safety.windows.length > 0) {
      truncated = true;
      const removed = current.safety.windows.pop();
      current = {
        ...current,
        refs: removed
          ? current.refs.filter(
              (ref) => !(ref.type === 'SAFETY_WINDOW' && ref.id === removed.id),
            )
          : current.refs,
        limits: { ...current.limits, truncated },
      };
    }
    if (overBudget(current) && current.safety.latestCheck) {
      truncated = true;
      current = {
        ...current,
        safety: { ...current.safety, latestCheck: null },
        refs: current.refs.filter((ref) => ref.type !== 'SAFETY_CHECK'),
        limits: { ...current.limits, truncated },
      };
    }
    if (overBudget(current)) {
      truncated = true;
      current = {
        ...current,
        safety: {
          available: false,
          reason: 'BUDGET_EXCEEDED',
          policyVersion: current.safety.policyVersion,
          windows: [],
          latestCheck: null,
        },
        refs: current.refs.filter(
          (ref) => ref.type !== 'SAFETY_WINDOW' && ref.type !== 'SAFETY_CHECK',
        ),
        limits: { ...current.limits, truncated },
      };
    }
    if (overBudget(current) && current.farm) {
      truncated = true;
      const farm = current.farm;
      current = {
        ...current,
        farm: {
          ...farm,
          displayName: farm.displayName.slice(0, 80),
          purpose: farm.purpose?.slice(0, 80) ?? null,
          soilType: farm.soilType?.slice(0, 60) ?? null,
          soilNotes: farm.soilNotes?.slice(0, 80) ?? null,
          baselineInputNote: farm.baselineInputNote?.slice(0, 80) ?? null,
          waterSource: farm.waterSource?.slice(0, 60) ?? null,
        },
        limits: { ...current.limits, truncated },
      };
    }
    if (overBudget(current) && current.farm) {
      truncated = true;
      current = {
        ...current,
        farm: null,
        refs: current.refs.filter((ref) => ref.type !== 'FARM'),
        limits: { ...current.limits, truncated },
      };
    }
    while (overBudget(current) && current.units.length > 0) {
      truncated = true;
      const removed = current.units.pop();
      current = {
        ...current,
        refs: removed
          ? current.refs.filter(
              (ref) =>
                !(ref.type === 'PRODUCTION_UNIT' && ref.id === removed.id),
            )
          : current.refs,
        limits: { ...current.limits, truncated },
      };
    }
    while (overBudget(current) && current.sites.length > 0) {
      truncated = true;
      const removed = current.sites.pop();
      current = {
        ...current,
        refs: removed
          ? current.refs.filter(
              (ref) => !(ref.type === 'SITE' && ref.id === removed.id),
            )
          : current.refs,
        limits: { ...current.limits, truncated },
      };
    }
    const chars = JSON.stringify({ ...current, size: undefined }).length;
    return {
      ...current,
      limits: { ...current.limits, truncated },
      size: {
        chars,
        estimatedTokens: Math.ceil(chars / CONTEXT_LIMITS.charsPerToken),
        truncated,
      },
    };
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}
