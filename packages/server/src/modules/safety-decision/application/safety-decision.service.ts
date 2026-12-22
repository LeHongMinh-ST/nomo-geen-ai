import { Inject, Injectable } from '@nestjs/common';
import type {
  OutputType,
  Prisma,
  SafetyCheck,
  SafetyCheckType,
  SafetyWindow,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { inferOutputTypeFromText } from '../../../shared/text/output-type.util.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import type { ProductWithUses } from '../../knowledge/domain/knowledge.repository.js';
import {
  SAFETY_REPOSITORY,
  type SafetyRepository,
  type UnitScope,
} from '../domain/safety.repository.js';
import {
  type ApplicationEvaluation,
  DATA_COMPLETENESS_FULL,
  DEFAULT_STANDARDS_KEY,
  evaluateApplication,
  evaluateStandards as evaluateStandardsPolicy,
  REASON,
  SAFETY_DISCLAIMER,
  SAFETY_POLICY_VERSION,
  SAFETY_RULE_PACK_VERSION,
  STANDARDS_DISCLAIMER,
  type StandardsEvidence,
} from '../domain/safety-policy.js';
import {
  DAY_MS,
  formatVnDateTime,
  remainingDays,
  toVnDateString,
} from '../domain/safety-time.js';

const OUTPUT_LABEL: Record<OutputType, string> = {
  PRODUCE: 'rau quả',
  MEAT: 'thịt',
  EGG: 'trứng',
  MILK: 'sữa',
  AQUA: 'cá, tôm',
};

export interface EvaluateCheckInput {
  checkType: SafetyCheckType;
  unitId?: string;
  siteId?: string;
  outputType?: OutputType;
  productKey?: string;
  productVersion?: number;
  quantity?: string;
  appliedAt?: string;
  doses?: string[];
  criteriaKey?: string;
  criteriaVersion?: number;
  actionType?: string;
}

export interface SafetyCheckResponse {
  checkId: string;
  checkType: SafetyCheckType;
  verdict: SafetyCheck['verdict'];
  dataCompleteness: number;
  reasonCodes: string[];
  safeFrom?: string;
  remainingDays?: number;
  appliedAt?: string;
  withholdDays?: number | null;
  productKey?: string | null;
  productVersion?: number | null;
  outputType?: OutputType;
  evidenceRefs: unknown[];
  policyVersion: string;
  rulePackVersion: string;
  disclaimer?: string;
  criteriaKey?: string;
  criteriaVersion?: number;
  checklist?: Array<{
    key: string;
    title: string;
    description?: string;
    status: string;
    reasonCodes: string[];
    evidenceRefs: unknown[];
  }>;
}

export interface PreparedApplication {
  decision: ApplicationEvaluation;
  unit: UnitScope | null;
  product: ProductWithUses | null;
  unitId?: string;
  siteId?: string;
  outputType?: OutputType;
  inputSnapshot: Record<string, unknown>;
}

export interface SafetyStatusResult {
  verdict: SafetyCheck['verdict'];
  dataCompleteness: number;
  reasonCodes: string[];
  safeFrom?: Date;
  remainingDays?: number;
  windows: SafetyWindow[];
  warnings: Array<{
    eventId: string;
    checkId?: string;
    reasonCodes: string[];
  }>;
  evidenceRefs: Array<Record<string, unknown>>;
  policyVersion: string;
  rulePackVersion: string;
}

export interface HarvestAnswer {
  answerText: string;
  answerKind: 'GROUNDED' | 'ESCALATE' | 'REFUSED';
  status: 'GROUNDED' | 'BLOCKED' | 'CLARIFY';
  verdict: SafetyCheck['verdict'];
  reasonCodes: string[];
  safeFrom?: Date;
  remainingDays?: number;
  evidenceRefs: Array<Record<string, unknown>>;
  policyVersion: string;
  rulePackVersion: string;
}

export interface HarvestSafetyQuery {
  unitId: string;
  outputType?: string;
  harvestedAt: Date;
  dayOnly: boolean;
}

@Injectable()
export class SafetyDecisionService {
  constructor(
    @Inject(SAFETY_REPOSITORY)
    private readonly repo: SafetyRepository,
    private readonly catalog: ProductCatalogService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async evaluateCheck(
    actor: { householdId: string; accountId: string },
    input: EvaluateCheckInput,
  ): Promise<SafetyCheckResponse> {
    const now = this.clock.now();
    if (input.checkType === 'PRE_ACTION') {
      return this.evaluatePreAction(actor, input, now);
    }
    if (input.checkType === 'PRE_HARVEST') {
      return this.evaluatePreHarvest(actor, input, now);
    }
    return this.evaluateStandards(actor, input, now);
  }

  async evaluateForCapture(
    householdId: string,
    input: {
      unitId?: string;
      siteId?: string;
      productKey?: string;
      productVersion?: number;
      outputType?: OutputType;
      appliedAt?: string;
      doses?: string[];
      quantity?: string;
      actionType?: string;
    },
  ): Promise<PreparedApplication> {
    const now = this.clock.now();
    return this.prepareApplication(householdId, input, 'PRE_ACTION', now);
  }

  async recordApplicationCheck(
    tx: Prisma.TransactionClient | undefined,
    actorId: string,
    input: {
      householdId: string;
      unitId?: string | null;
      siteId?: string | null;
      checkType: SafetyCheckType;
      actionType?: string | null;
      sourceEventId?: string | null;
      prepared: PreparedApplication;
    },
  ): Promise<SafetyCheck> {
    const { decision, inputSnapshot } = input.prepared;
    return this.repo.createSafetyCheck(
      {
        id: uuidv7(),
        householdId: input.householdId,
        unitId: input.unitId ?? null,
        siteId: input.siteId ?? null,
        checkType: input.checkType,
        actionType: input.actionType ?? null,
        verdict: decision.verdict,
        dataCompleteness: decision.dataCompleteness,
        reasonCodes: decision.reasonCodes,
        details: {
          ...decision.details,
          safeFrom: decision.safeFrom ? decision.safeFrom.toISOString() : null,
          appliedAt: decision.appliedAt
            ? decision.appliedAt.toISOString()
            : null,
          withholdDays: decision.withholdDays ?? null,
          contraindicated: decision.contraindicated,
          outputType: decision.outputType ?? null,
        },
        inputSnapshot,
        evidenceRefs: decision.evidenceRefs,
        rulePackVersion: SAFETY_RULE_PACK_VERSION,
        policyVersion: SAFETY_POLICY_VERSION,
        productKey: decision.productKey ?? null,
        productVersion: decision.productVersion ?? null,
        sourceEventId: input.sourceEventId ?? null,
        createdBy: actorId,
      },
      tx,
    );
  }

  async openWindowForApplication(
    tx: Prisma.TransactionClient,
    input: {
      householdId: string;
      unitId: string;
      sourceEventId: string;
      prepared: PreparedApplication;
      supersedesId?: string | null;
    },
  ): Promise<SafetyWindow | null> {
    const { decision } = input.prepared;
    if (
      !decision.windowEligible ||
      decision.contraindicated ||
      typeof decision.withholdDays !== 'number' ||
      decision.withholdDays <= 0 ||
      !decision.safeFrom ||
      !decision.productKey ||
      decision.productVersion === undefined ||
      !decision.outputType ||
      !decision.appliedAt
    ) {
      return null;
    }
    return this.repo.createSafetyWindow(
      {
        id: uuidv7(),
        householdId: input.householdId,
        unitId: input.unitId,
        sourceEventId: input.sourceEventId,
        outputType: decision.outputType,
        productKey: decision.productKey,
        productVersion: decision.productVersion,
        withholdDays: decision.withholdDays,
        appliedAt: decision.appliedAt,
        safeFrom: decision.safeFrom,
        policyVersion: SAFETY_POLICY_VERSION,
        supersedesId: input.supersedesId ?? null,
      },
      tx,
    );
  }

  async recordRejectedCheck(
    actor: { householdId: string; accountId: string },
    input: {
      unitId?: string;
      siteId?: string;
      actionType?: string;
      prepared: PreparedApplication;
    },
  ): Promise<SafetyCheck> {
    return this.recordApplicationCheck(undefined, actor.accountId, {
      householdId: actor.householdId,
      unitId: input.unitId,
      siteId: input.siteId,
      checkType: 'PRE_ACTION',
      actionType: input.actionType,
      prepared: input.prepared,
    });
  }

  async getStatus(
    actor: { householdId: string },
    filters: { unitId?: string; siteId?: string; outputType?: OutputType },
  ) {
    const unit = filters.unitId
      ? await this.requireUnit(actor.householdId, filters.unitId)
      : null;
    const site = filters.siteId
      ? await this.requireSite(actor.householdId, filters.siteId)
      : null;
    if (unit && site && unit.siteId !== site.id) {
      throw badRequest(
        'SITE_UNIT_MISMATCH',
        'Khu vực không chứa đơn vị sản xuất đã chọn.',
      );
    }
    const status = await this.computeStatus(
      actor.householdId,
      {
        unitId: unit?.id,
        ...(unit ? {} : site ? { siteId: site.id } : {}),
        outputType: filters.outputType,
      },
      this.clock.now(),
    );
    return this.presentStatus(status);
  }

  async listWindows(
    actor: { householdId: string },
    filters: { unitId?: string },
  ) {
    const unit = filters.unitId
      ? await this.requireUnit(actor.householdId, filters.unitId)
      : null;
    const now = this.clock.now();
    await this.repo.expireWindows(actor.householdId, now, {
      unitId: unit?.id,
    });
    const windows = await this.repo.listWindows(actor.householdId, {
      unitId: unit?.id,
    });
    return windows.map((window) => this.presentWindow(window));
  }

  async getLatestSafetyState(householdId: string, unitIds: string[]) {
    const now = this.clock.now();
    await this.repo.expireWindows(householdId, now, {});
    const [windows, checks] = await Promise.all([
      this.repo.listWindows(householdId, {}),
      this.repo.listLatestChecks(householdId, { limit: 20 }),
    ]);
    const scopedWindows = windows.filter((window) => {
      if (window.status !== 'ACTIVE') return false;
      if (window.safeFrom.getTime() <= now.getTime()) return false;
      return unitIds.length === 0 || unitIds.includes(window.unitId);
    });
    const latestCheck =
      checks.find(
        (check) =>
          !check.unitId ||
          unitIds.length === 0 ||
          unitIds.includes(check.unitId),
      ) ?? null;
    return {
      available: true,
      policyVersion: SAFETY_POLICY_VERSION,
      disclaimer: SAFETY_DISCLAIMER,
      windows: scopedWindows.map((window) => ({
        id: window.id,
        windowId: window.id,
        householdId: window.householdId,
        unitId: window.unitId,
        sourceEventId: window.sourceEventId,
        outputType: window.outputType,
        productKey: window.productKey,
        productVersion: window.productVersion,
        withholdDays: window.withholdDays,
        appliedAt: window.appliedAt.toISOString(),
        safeFrom: window.safeFrom.toISOString(),
        status: window.status,
        policyVersion: window.policyVersion,
        supersedesId: window.supersedesId,
        createdAt: window.createdAt.toISOString(),
      })),
      latestCheck: latestCheck
        ? {
            id: latestCheck.id,
            unitId: latestCheck.unitId,
            checkType: latestCheck.checkType,
            actionType: latestCheck.actionType,
            verdict: latestCheck.verdict,
            dataCompleteness: String(latestCheck.dataCompleteness),
            reasonCodes: latestCheck.reasonCodes,
            productKey: latestCheck.productKey,
            createdAt: latestCheck.createdAt.toISOString(),
          }
        : null,
    };
  }

  /** Newest VietGAP checklist of each crop or herd, as "passed of total". */
  async getLatestStandards(householdId: string, unitIds: string[]) {
    if (unitIds.length === 0) return [];
    const checks = await this.repo.listLatestChecks(householdId, {
      checkType: 'STANDARDS',
      limit: 200,
    });
    return unitIds.flatMap((unitId) => {
      for (const check of checks) {
        if (check.unitId !== unitId) continue;
        const { checklist = [] } = (check.details ?? {}) as {
          checklist?: Array<{ status: string }>;
        };
        // A run without criteria has nothing to count.
        if (checklist.length === 0) continue;
        return [
          {
            unitId,
            passed: checklist.filter((item) => item.status === 'Đạt').length,
            total: checklist.length,
            checkedAt: check.createdAt.toISOString(),
          },
        ];
      }
      return [];
    });
  }

  async answerHarvestQuestion(
    householdId: string,
    input: {
      question: string;
      unitId?: string;
      siteId?: string;
      outputType?: OutputType;
    },
  ): Promise<HarvestAnswer> {
    const now = this.clock.now();
    let unitId = input.unitId;
    if (unitId) {
      const unit = await this.requireUnit(householdId, unitId);
      unitId = unit.id;
    }
    let matchedUnit: UnitScope | null = null;
    if (unitId) {
      matchedUnit = await this.requireUnit(householdId, unitId);
    } else {
      const units = (await this.repo.listHouseholdUnits(householdId)).filter(
        (unit) => !input.siteId || unit.siteId === input.siteId,
      );
      const normalized = normalizeText(input.question);
      const matches = units.filter((unit) => {
        const species = normalizeText(unit.speciesLabel);
        const site = normalizeText(unit.site.name);
        return (
          (species.length >= 2 && normalized.includes(species)) ||
          (site.length >= 2 && normalized.includes(site))
        );
      });
      const unique = [...new Map(matches.map((u) => [u.id, u])).values()];
      if (unique.length === 1) {
        unitId = unique[0]?.id;
        matchedUnit = unique[0]
          ? await this.requireUnit(householdId, unique[0].id)
          : null;
      }
    }
    const outputType =
      input.outputType ??
      inferOutputTypeFromDomain(matchedUnit?.domain) ??
      inferOutputTypeFromText(input.question);
    const status = await this.computeStatus(
      householdId,
      {
        unitId,
        ...(unitId || !input.siteId ? {} : { siteId: input.siteId }),
        outputType,
      },
      now,
    );
    return this.buildHarvestAnswer(status, outputType, unitId);
  }

  async evaluatePreAction(
    actor: { householdId: string; accountId: string },
    input: EvaluateCheckInput,
    now: Date,
  ): Promise<SafetyCheckResponse> {
    const prepared = await this.prepareApplication(
      actor.householdId,
      input,
      'PRE_ACTION',
      now,
    );
    const check = await this.recordApplicationCheck(
      undefined,
      actor.accountId,
      {
        householdId: actor.householdId,
        unitId: prepared.unitId,
        siteId: prepared.siteId,
        checkType: 'PRE_ACTION',
        actionType:
          input.actionType ??
          (prepared.decision.outputType ? 'INPUT_APPLICATION' : undefined),
        prepared,
      },
    );
    return this.presentCheck(check, prepared.decision.safeFrom, now);
  }

  async evaluatePreHarvest(
    actor: { householdId: string; accountId: string },
    input: EvaluateCheckInput,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyCheckResponse> {
    if (input.productKey || input.appliedAt || input.doses?.length) {
      const prepared = await this.prepareApplication(
        actor.householdId,
        input,
        'PRE_HARVEST',
        now,
      );
      const check = await this.recordApplicationCheck(tx, actor.accountId, {
        householdId: actor.householdId,
        unitId: prepared.unitId,
        siteId: prepared.siteId,
        checkType: 'PRE_HARVEST',
        actionType: input.actionType ?? 'HARVEST_CHECK',
        prepared,
      });
      return this.presentCheck(check, prepared.decision.safeFrom, now);
    }
    const unit = input.unitId
      ? await this.requireUnit(actor.householdId, input.unitId)
      : null;
    const site = input.siteId
      ? await this.requireSite(actor.householdId, input.siteId)
      : null;
    if (unit && site && unit.siteId !== site.id) {
      throw badRequest(
        'SITE_UNIT_MISMATCH',
        'Khu vực không chứa đơn vị sản xuất đã chọn.',
      );
    }
    const siteId = unit?.siteId ?? site?.id;
    const outputType =
      input.outputType ?? inferOutputTypeFromDomain(unit?.domain);
    const status = await this.computeStatus(
      actor.householdId,
      {
        unitId: unit?.id,
        ...(unit ? {} : site ? { siteId: site.id } : {}),
        outputType,
      },
      now,
    );
    const check = await this.repo.createSafetyCheck(
      {
        id: uuidv7(),
        householdId: actor.householdId,
        unitId: unit?.id ?? null,
        siteId: siteId ?? null,
        checkType: 'PRE_HARVEST',
        actionType: input.actionType ?? 'HARVEST_CHECK',
        verdict: status.verdict,
        dataCompleteness: status.dataCompleteness,
        reasonCodes: status.reasonCodes,
        details: {
          statusSummary: {
            safeFrom: status.safeFrom ? status.safeFrom.toISOString() : null,
            remainingDays: status.remainingDays ?? null,
            warnings: status.warnings,
          },
        },
        inputSnapshot: {
          unitId: unit?.id ?? null,
          siteId: siteId ?? null,
          outputType: outputType ?? null,
        },
        evidenceRefs: status.evidenceRefs,
        rulePackVersion: SAFETY_RULE_PACK_VERSION,
        policyVersion: SAFETY_POLICY_VERSION,
        sourceEventId: null,
        createdBy: actor.accountId,
      },
      tx,
    );
    return this.presentCheck(check, status.safeFrom, now);
  }

  /** Safety of a harvest at the time it was picked, without storing anything. */
  async harvestStatus(
    householdId: string,
    input: HarvestSafetyQuery,
    tx?: Prisma.TransactionClient,
  ) {
    const from = input.dayOnly
      ? new Date(`${toVnDateString(input.harvestedAt)}T00:00:00+07:00`)
      : input.harvestedAt;
    const usedUntil = input.dayOnly
      ? new Date(from.getTime() + DAY_MS - 1)
      : input.harvestedAt;
    return this.computeStatus(
      householdId,
      {
        unitId: input.unitId,
        ...(input.outputType
          ? { outputType: input.outputType as OutputType }
          : {}),
      },
      from,
      { usedUntil, ...(tx ? { tx } : {}) },
    );
  }

  /** Stores the check of a harvest that already happened; never blocks it. */
  async recordHarvestCheck(
    tx: Prisma.TransactionClient,
    actor: { householdId: string; accountId: string },
    input: HarvestSafetyQuery & { siteId: string; sourceEventId: string },
  ) {
    const status = await this.harvestStatus(actor.householdId, input, tx);
    const check = await this.repo.createSafetyCheck(
      {
        id: uuidv7(),
        householdId: actor.householdId,
        unitId: input.unitId,
        siteId: input.siteId,
        checkType: 'PRE_HARVEST',
        actionType: 'HARVEST_RECORDED',
        verdict: status.verdict,
        dataCompleteness: status.dataCompleteness,
        reasonCodes: status.reasonCodes,
        details: {
          harvestedAt: input.harvestedAt.toISOString(),
          statusSummary: {
            safeFrom: status.safeFrom ? status.safeFrom.toISOString() : null,
            warnings: status.warnings,
          },
        },
        inputSnapshot: {
          unitId: input.unitId,
          siteId: input.siteId,
          outputType: input.outputType ?? null,
        },
        evidenceRefs: status.evidenceRefs,
        rulePackVersion: SAFETY_RULE_PACK_VERSION,
        policyVersion: SAFETY_POLICY_VERSION,
        sourceEventId: input.sourceEventId,
        createdBy: actor.accountId,
      },
      tx,
    );
    return { check, safeFrom: status.safeFrom ?? null };
  }

  async evaluateStandards(
    actor: { householdId: string; accountId: string },
    input: EvaluateCheckInput,
    now: Date,
  ): Promise<SafetyCheckResponse> {
    const unit = input.unitId
      ? await this.requireUnit(actor.householdId, input.unitId)
      : null;
    const site = input.siteId
      ? await this.requireSite(actor.householdId, input.siteId)
      : null;
    if (unit && site && unit.siteId !== site.id) {
      throw badRequest(
        'SITE_UNIT_MISMATCH',
        'Khu vực không chứa đơn vị sản xuất đã chọn.',
      );
    }
    const siteId = unit?.siteId ?? site?.id;
    const scopeFilters = {
      unitId: unit?.id,
      ...(unit ? {} : site ? { siteId: site.id } : {}),
    };
    const criteriaKey =
      input.criteriaKey?.trim() ||
      (unit
        ? DEFAULT_STANDARDS_KEYS_BY_DOMAIN[unit.domain]
        : DEFAULT_STANDARDS_KEY);
    const criteria = await this.catalog.findStandardsCriteria(
      criteriaKey,
      input.criteriaVersion,
    );
    if (!criteria) {
      return this.persistFailedStandards(
        actor,
        input,
        criteriaKey,
        input.criteriaVersion,
        REASON.CRITERIA_NOT_FOUND,
        'Chưa có bộ tiêu chí đã duyệt cho mã này.',
        now,
      );
    }
    if (criteria.status !== 'APPROVED') {
      return this.persistFailedStandards(
        actor,
        input,
        criteria.key,
        criteria.version,
        REASON.CRITERIA_NOT_APPROVED,
        'Bộ tiêu chí chưa được duyệt nên không được sử dụng.',
        now,
      );
    }
    const events = await this.repo.listEventsForScope(actor.householdId, {
      ...scopeFilters,
    });
    const inputEventsRaw = events.filter(
      (event) =>
        event.eventType === 'FERTILIZING' ||
        event.eventType === 'PESTICIDE_APPLICATION' ||
        event.eventType === 'VACCINATION',
    );
    const eventIds = inputEventsRaw.map((event) => event.id);
    const [checksRaw, windowsRaw, scopeChecks] = await Promise.all([
      this.repo.listChecksBySourceEventIds(actor.householdId, eventIds),
      this.repo.listWindowsBySourceEventIds(actor.householdId, eventIds),
      this.repo.listLatestChecks(actor.householdId, {
        ...scopeFilters,
        limit: 100,
      }),
    ]);
    const latestCheckByEvent = new Map<string, SafetyCheck>();
    for (const check of checksRaw) {
      if (check.sourceEventId && !latestCheckByEvent.has(check.sourceEventId)) {
        latestCheckByEvent.set(check.sourceEventId, check);
      }
    }
    const windowByEvent = new Map<string, SafetyWindow>();
    for (const window of windowsRaw) {
      if (
        window.status !== 'SUPERSEDED' &&
        !windowByEvent.has(window.sourceEventId)
      ) {
        windowByEvent.set(window.sourceEventId, window);
      }
    }
    await this.repo.expireWindows(actor.householdId, now, scopeFilters);
    const scopedWindows = await this.repo.listWindows(
      actor.householdId,
      scopeFilters,
    );
    const activeWindows = scopedWindows.filter(
      (window) =>
        window.status === 'ACTIVE' && window.safeFrom.getTime() > now.getTime(),
    );
    const siteRef = unit?.site
      ? { siteId: unit.site.id, farmId: unit.site.farmId }
      : site
        ? { siteId: site.id, farmId: site.farmId }
        : undefined;
    const evidence: StandardsEvidence = {
      scopeSpecified: Boolean(input.unitId || input.siteId),
      siteRef,
      events: events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
      })),
      inputEvents: inputEventsRaw.map((event) => {
        const check = latestCheckByEvent.get(event.id);
        const window = windowByEvent.get(event.id);
        return {
          eventId: event.id,
          check: check
            ? {
                id: check.id,
                verdict: check.verdict,
                reasonCodes: check.reasonCodes,
              }
            : null,
          window: window
            ? {
                id: window.id,
                safeFrom: window.safeFrom,
                status: window.status,
              }
            : null,
        };
      }),
      activeWindows: activeWindows.map((window) => ({
        id: window.id,
        safeFrom: window.safeFrom,
      })),
      checks: scopeChecks.map((check) => ({
        id: check.id,
        verdict: check.verdict,
      })),
    };
    const evaluation = evaluateStandardsPolicy(
      {
        id: criteria.id,
        key: criteria.key,
        version: criteria.version,
        title: criteria.title,
        description: criteria.description,
        requires: criteria.requires,
        status: criteria.status,
      },
      evidence,
    );
    const storedDetails = {
      checklist: evaluation.checklist.map((item) => ({
        key: item.key,
        status: item.status,
        reasonCodes: item.reasonCodes,
        evidenceRefs: item.evidenceRefs,
      })),
      disclaimer: STANDARDS_DISCLAIMER,
    };
    const check = await this.repo.createSafetyCheck({
      id: uuidv7(),
      householdId: actor.householdId,
      unitId: unit?.id ?? null,
      siteId: siteId ?? null,
      checkType: 'STANDARDS',
      actionType: 'STANDARDS_CHECK',
      verdict: evaluation.verdict,
      dataCompleteness: evaluation.dataCompleteness,
      reasonCodes: evaluation.reasonCodes,
      details: storedDetails,
      inputSnapshot: {
        criteriaKey: criteria.key,
        criteriaVersion: criteria.version,
        unitId: unit?.id ?? null,
        siteId: siteId ?? null,
      },
      evidenceRefs: evaluation.evidenceRefs,
      rulePackVersion: SAFETY_RULE_PACK_VERSION,
      policyVersion: SAFETY_POLICY_VERSION,
      criteriaKey: criteria.key,
      criteriaVersion: criteria.version,
      sourceEventId: null,
      createdBy: actor.accountId,
    });
    return {
      checkId: check.id,
      checkType: check.checkType,
      verdict: check.verdict,
      dataCompleteness: check.dataCompleteness,
      reasonCodes: check.reasonCodes,
      evidenceRefs: evaluation.evidenceRefs,
      policyVersion: SAFETY_POLICY_VERSION,
      rulePackVersion: SAFETY_RULE_PACK_VERSION,
      disclaimer: STANDARDS_DISCLAIMER,
      criteriaKey: criteria.key,
      criteriaVersion: criteria.version,
      checklist: evaluation.checklist,
    };
  }

  private async persistFailedStandards(
    actor: { householdId: string; accountId: string },
    input: EvaluateCheckInput,
    criteriaKey: string,
    criteriaVersion: number | undefined,
    reasonCode: string,
    message: string,
    now: Date,
  ): Promise<SafetyCheckResponse> {
    void now;
    const evidenceRefs = [
      {
        type: 'STANDARDS_CRITERIA',
        key: criteriaKey,
        version: criteriaVersion ?? null,
        status: reasonCode,
      },
    ];
    const check = await this.repo.createSafetyCheck({
      id: uuidv7(),
      householdId: actor.householdId,
      unitId: input.unitId ?? null,
      siteId: input.siteId ?? null,
      checkType: 'STANDARDS',
      actionType: 'STANDARDS_CHECK',
      verdict: 'B',
      dataCompleteness: 0,
      reasonCodes: [reasonCode],
      details: { message, disclaimer: STANDARDS_DISCLAIMER },
      inputSnapshot: {
        criteriaKey,
        criteriaVersion: criteriaVersion ?? null,
        unitId: input.unitId ?? null,
        siteId: input.siteId ?? null,
      },
      evidenceRefs,
      rulePackVersion: SAFETY_RULE_PACK_VERSION,
      policyVersion: SAFETY_POLICY_VERSION,
      criteriaKey,
      criteriaVersion: criteriaVersion ?? null,
      sourceEventId: null,
      createdBy: actor.accountId,
    });
    return {
      checkId: check.id,
      checkType: check.checkType,
      verdict: check.verdict,
      dataCompleteness: check.dataCompleteness,
      reasonCodes: check.reasonCodes,
      evidenceRefs,
      policyVersion: SAFETY_POLICY_VERSION,
      rulePackVersion: SAFETY_RULE_PACK_VERSION,
      disclaimer: STANDARDS_DISCLAIMER,
      criteriaKey,
      ...(criteriaVersion !== undefined ? { criteriaVersion } : {}),
      checklist: [],
    };
  }

  private async prepareApplication(
    householdId: string,
    input: {
      unitId?: string;
      siteId?: string;
      productKey?: string;
      productVersion?: number;
      outputType?: OutputType;
      appliedAt?: string;
      doses?: string[];
      quantity?: string;
      actionType?: string;
    },
    mode: 'PRE_ACTION' | 'PRE_HARVEST',
    now: Date,
  ): Promise<PreparedApplication> {
    const unit = input.unitId
      ? await this.requireUnit(householdId, input.unitId)
      : null;
    const site = input.siteId
      ? await this.requireSite(householdId, input.siteId)
      : null;
    if (unit && site && unit.siteId !== site.id) {
      throw badRequest(
        'SITE_UNIT_MISMATCH',
        'Khu vực không chứa đơn vị sản xuất đã chọn.',
      );
    }
    const product = input.productKey
      ? await this.catalog.findProductByKey(
          input.productKey,
          input.productVersion,
        )
      : null;
    const outputType =
      input.outputType ??
      inferOutputTypeFromDomain(unit?.domain) ??
      inferSingleOutputType(product);
    const decision = evaluateApplication({
      product,
      productKey: input.productKey,
      productVersion: input.productVersion,
      outputType,
      speciesId: unit?.speciesId ?? null,
      appliedAt: input.appliedAt,
      doses: input.doses,
      now,
      mode,
    });
    return {
      decision,
      unit,
      product,
      unitId: unit?.id ?? input.unitId,
      siteId: input.siteId ?? unit?.siteId,
      outputType,
      inputSnapshot: {
        productKey: input.productKey ?? null,
        productVersion: input.productVersion ?? null,
        outputType: outputType ?? null,
        speciesId: unit?.speciesId ?? null,
        appliedAt: input.appliedAt ?? null,
        doses: input.doses ?? null,
        quantity: input.quantity ?? null,
        actionType: input.actionType ?? null,
      },
    };
  }

  private async computeStatus(
    householdId: string,
    filters: { unitId?: string; siteId?: string; outputType?: OutputType },
    now: Date,
    options: { usedUntil?: Date; tx?: Prisma.TransactionClient } = {},
  ): Promise<SafetyStatusResult> {
    const { tx, usedUntil } = options;
    // What was sprayed after a past harvest says nothing about that harvest.
    const before = (at: Date) => !usedUntil || at <= usedUntil;
    await this.repo.expireWindows(householdId, now, filters, tx);
    const windows = (
      await this.repo.listWindows(householdId, filters, tx)
    ).filter((window) => before(window.appliedAt));
    const events = (
      await this.repo.listEventsForScope(
        householdId,
        {
          unitId: filters.unitId,
          siteId: filters.siteId,
          inputOnly: true,
        },
        tx,
      )
    ).filter((event) => before(event.occurredAt));
    const filteredEvents = filters.outputType
      ? events.filter((event) => {
          const payload = asRecord(event.payload);
          return (
            typeof payload.outputType !== 'string' ||
            payload.outputType === filters.outputType
          );
        })
      : events;
    const eventIds = filteredEvents.map((event) => event.id);
    const [checks, sourceWindows] = await Promise.all([
      this.repo.listChecksBySourceEventIds(householdId, eventIds, tx),
      this.repo.listWindowsBySourceEventIds(householdId, eventIds, tx),
    ]);
    const latestCheckByEvent = new Map<string, SafetyCheck>();
    for (const check of checks) {
      if (check.sourceEventId && !latestCheckByEvent.has(check.sourceEventId)) {
        latestCheckByEvent.set(check.sourceEventId, check);
      }
    }
    const windowByEvent = new Map<string, SafetyWindow>();
    for (const window of sourceWindows) {
      if (!windowByEvent.has(window.sourceEventId)) {
        windowByEvent.set(window.sourceEventId, window);
      }
    }
    const warnings: SafetyStatusResult['warnings'] = [];
    for (const event of filteredEvents) {
      const check = latestCheckByEvent.get(event.id);
      const window = windowByEvent.get(event.id);
      if (!check) {
        warnings.push({
          eventId: event.id,
          reasonCodes: [REASON.INPUT_EVENT_MISSING_RULE_DATA],
        });
        continue;
      }
      if (check.verdict === 'B' || check.verdict === 'C') {
        warnings.push({
          eventId: event.id,
          checkId: check.id,
          reasonCodes: [
            REASON.INPUT_EVENT_MISSING_RULE_DATA,
            ...check.reasonCodes,
          ],
        });
        continue;
      }
      if (!window) {
        const details = asRecord(check.details);
        const withholdDays =
          typeof details.withholdDays === 'number'
            ? details.withholdDays
            : null;
        if (withholdDays !== 0) {
          warnings.push({
            eventId: event.id,
            checkId: check.id,
            reasonCodes: [REASON.INPUT_EVENT_MISSING_RULE_DATA],
          });
        }
      }
    }
    const applicableWindows = windows.filter(
      (window) => window.status !== 'SUPERSEDED',
    );
    const activeWindows = applicableWindows.filter(
      // By date, not by status: a window expired today was open last week.
      (window) => window.safeFrom.getTime() > now.getTime(),
    );
    const reasonCodes: string[] = [];
    let verdict: SafetyCheck['verdict'] = 'A';
    let dataCompleteness = DATA_COMPLETENESS_FULL;
    if (activeWindows.length > 0) {
      verdict = 'C';
      reasonCodes.push(REASON.ACTIVE_WITHHOLD_WINDOW);
    }
    if (warnings.length > 0) {
      reasonCodes.push(REASON.INPUT_EVENT_MISSING_RULE_DATA);
      for (const warning of warnings) {
        reasonCodes.push(...warning.reasonCodes);
      }
      for (const warning of warnings) {
        if (warning.checkId) {
          const check = latestCheckByEvent.get(warning.eventId);
          if (check)
            dataCompleteness = Math.min(
              dataCompleteness,
              check.dataCompleteness,
            );
        } else {
          dataCompleteness = Math.min(dataCompleteness, 40);
        }
      }
      if (verdict !== 'C') verdict = 'B';
    }
    if (
      activeWindows.length === 0 &&
      warnings.length === 0 &&
      applicableWindows.length === 0 &&
      filteredEvents.length === 0
    ) {
      verdict = 'B';
      dataCompleteness = 0;
      reasonCodes.push(REASON.NO_SAFETY_DATA);
    } else if (activeWindows.length === 0 && warnings.length === 0) {
      verdict = 'A';
      dataCompleteness = DATA_COMPLETENESS_FULL;
      reasonCodes.push(REASON.SAFE_PER_RECORDED_DATA);
    }
    const safeDates = [
      ...applicableWindows.map((window) => window.safeFrom.getTime()),
      ...filteredEvents
        .map((event) => {
          const check = latestCheckByEvent.get(event.id);
          const details = check ? asRecord(check.details) : {};
          return typeof details.safeFrom === 'string'
            ? Date.parse(details.safeFrom)
            : Number.NaN;
        })
        .filter((value) => Number.isFinite(value)),
    ];
    const safeFrom =
      safeDates.length > 0 ? new Date(Math.max(...safeDates)) : undefined;
    const evidenceRefs: Array<Record<string, unknown>> = [
      ...applicableWindows.map((window) => ({
        type: 'SAFETY_WINDOW',
        id: window.id,
        sourceEventId: window.sourceEventId,
        safeFrom: window.safeFrom.toISOString(),
        productKey: window.productKey,
        productVersion: window.productVersion,
        outputType: window.outputType,
        status: window.status,
      })),
      ...filteredEvents.map((event) => ({
        type: 'EVENT_LOG',
        id: event.id,
        occurredAt: event.occurredAt.toISOString(),
      })),
      ...checks.map((check) => ({
        type: 'SAFETY_CHECK',
        id: check.id,
        verdict: check.verdict,
        reasonCodes: check.reasonCodes,
      })),
    ];
    return {
      verdict,
      dataCompleteness,
      reasonCodes: [...new Set(reasonCodes)],
      ...(safeFrom
        ? { safeFrom, remainingDays: remainingDays(now, safeFrom) }
        : {}),
      windows,
      warnings,
      evidenceRefs,
      policyVersion: SAFETY_POLICY_VERSION,
      rulePackVersion: SAFETY_RULE_PACK_VERSION,
    };
  }

  private presentStatus(status: SafetyStatusResult) {
    return {
      verdict: status.verdict,
      dataCompleteness: status.dataCompleteness,
      reasonCodes: status.reasonCodes,
      ...(status.safeFrom
        ? {
            safeFrom: status.safeFrom.toISOString(),
            remainingDays: status.remainingDays ?? 0,
          }
        : {}),
      windows: status.windows.map((window) => this.presentWindow(window)),
      warnings: status.warnings,
      evidenceRefs: status.evidenceRefs,
      policyVersion: status.policyVersion,
      rulePackVersion: status.rulePackVersion,
      disclaimer: SAFETY_DISCLAIMER,
    };
  }

  private presentCheck(
    check: SafetyCheck,
    safeFrom: Date | undefined,
    now: Date,
  ): SafetyCheckResponse {
    const details = asRecord(check.details);
    const appliedAt =
      typeof details.appliedAt === 'string' ? details.appliedAt : undefined;
    const withholdDays =
      typeof details.withholdDays === 'number' ? details.withholdDays : null;
    const productKey = check.productKey;
    const out: SafetyCheckResponse = {
      checkId: check.id,
      checkType: check.checkType,
      verdict: check.verdict,
      dataCompleteness: check.dataCompleteness,
      reasonCodes: check.reasonCodes,
      ...(safeFrom
        ? {
            safeFrom: safeFrom.toISOString(),
            remainingDays: remainingDays(now, safeFrom),
          }
        : {}),
      ...(appliedAt ? { appliedAt } : {}),
      withholdDays,
      ...(productKey ? { productKey } : {}),
      ...(check.productVersion !== null
        ? { productVersion: check.productVersion }
        : {}),
      ...(typeof details.outputType === 'string'
        ? { outputType: details.outputType as OutputType }
        : {}),
      evidenceRefs: asArray(check.evidenceRefs),
      policyVersion: check.policyVersion,
      rulePackVersion: check.rulePackVersion,
      disclaimer: SAFETY_DISCLAIMER,
    };
    return out;
  }

  private presentWindow(window: SafetyWindow) {
    return {
      windowId: window.id,
      householdId: window.householdId,
      unitId: window.unitId,
      sourceEventId: window.sourceEventId,
      outputType: window.outputType,
      productKey: window.productKey,
      productVersion: window.productVersion,
      withholdDays: window.withholdDays,
      appliedAt: window.appliedAt.toISOString(),
      safeFrom: window.safeFrom.toISOString(),
      status: window.status,
      policyVersion: window.policyVersion,
      supersedesId: window.supersedesId,
      createdAt: window.createdAt.toISOString(),
    };
  }

  private buildHarvestAnswer(
    status: SafetyStatusResult,
    outputType: OutputType | undefined,
    unitId: string | undefined,
  ): HarvestAnswer {
    const baseMeta = {
      verdict: status.verdict,
      policyVersion: status.policyVersion,
      rulePackVersion: status.rulePackVersion,
      evidenceRefs: status.evidenceRefs,
    };
    if (status.warnings.length > 0) {
      const warnings = status.warnings
        .flatMap((warning) => warning.reasonCodes)
        .filter((code) => code !== REASON.INPUT_EVENT_MISSING_RULE_DATA);
      const uniqueReasons = [
        ...new Set([REASON.INPUT_EVENT_MISSING_RULE_DATA, ...warnings]),
      ];
      const hasActive = status.reasonCodes.includes(
        REASON.ACTIVE_WITHHOLD_WINDOW,
      );
      const lines = [
        'Mình chưa thể kết luận an toàn để thu hoạch từ dữ liệu đã ghi: có lần sử dụng thuốc/phân chưa đủ dữ liệu an toàn bắt buộc (ví dụ thiếu thời gian cách ly hoặc sản phẩm chưa được duyệt).',
        'Vui lòng bổ sung sản phẩm đã duyệt và thời gian cách ly trên nhãn, hoặc hỏi cán bộ khuyến nông; mình sẽ không tự đặt ngày an toàn.',
      ];
      if (hasActive && status.safeFrom) {
        lines.push(
          `Hiện có cửa sổ cách ly đã ghi đến ${formatVnDateTime(status.safeFrom)} (còn ${status.remainingDays ?? 0} ngày), nhưng vẫn còn dữ liệu thiếu nên chưa thể kết luận cuối cùng.`,
        );
      }
      lines.push(SAFETY_DISCLAIMER);
      return {
        answerText: lines.join(' '),
        answerKind: 'ESCALATE',
        status: 'BLOCKED',
        reasonCodes: uniqueReasons,
        ...(status.safeFrom
          ? {
              safeFrom: status.safeFrom,
              remainingDays: status.remainingDays ?? 0,
            }
          : {}),
        ...baseMeta,
      };
    }
    if (status.reasonCodes.includes(REASON.NO_SAFETY_DATA)) {
      return {
        answerText: `Mình chưa có ghi nhận phun thuốc/bón phân nào cho ${unitId ? 'đơn vị sản xuất này' : 'hộ của bạn'}. Bạn cho biết sản phẩm đã dùng, ngày dùng và cây/con/ao để mình kiểm tra thời gian cách ly.`,
        answerKind: 'ESCALATE',
        status: 'CLARIFY',
        reasonCodes: status.reasonCodes,
        ...baseMeta,
      };
    }
    if (status.verdict === 'C' && status.safeFrom) {
      const days = status.remainingDays ?? 0;
      return {
        answerText:
          `Theo dữ liệu đã ghi, bạn chưa nên thu hoạch${outputType ? ` ${OUTPUT_LABEL[outputType]}` : ''} ngay. ` +
          `Thời gian cách ly đến ${formatVnDateTime(status.safeFrom)} (còn ${days} ngày theo giờ Việt Nam). ` +
          `Nguồn: nhật ký bạn đã ghi. ${SAFETY_DISCLAIMER}`,
        answerKind: 'GROUNDED',
        status: 'GROUNDED',
        reasonCodes: status.reasonCodes,
        safeFrom: status.safeFrom,
        remainingDays: days,
        ...baseMeta,
      };
    }
    if (status.verdict === 'A') {
      const when = status.safeFrom
        ? formatVnDateTime(status.safeFrom)
        : 'thời điểm đã ghi';
      const days = status.remainingDays ?? 0;
      return {
        answerText:
          `Theo dữ liệu đã ghi, bạn có thể thu hoạch${outputType ? ` ${OUTPUT_LABEL[outputType]}` : ''} từ ${when}` +
          `${days > 0 ? ` (còn ${days} ngày)` : ''}. ` +
          `Nguồn: nhật ký bạn đã ghi. ${SAFETY_DISCLAIMER}`,
        answerKind: 'GROUNDED',
        status: 'GROUNDED',
        reasonCodes: status.reasonCodes,
        ...(status.safeFrom
          ? { safeFrom: status.safeFrom, remainingDays: days }
          : {}),
        ...baseMeta,
      };
    }
    return {
      answerText:
        'Mình chưa đủ dữ liệu an toàn để kết luận thời điểm thu hoạch. Vui lòng bổ sung sản phẩm đã dùng và ngày dùng.',
      answerKind: 'ESCALATE',
      status: 'CLARIFY',
      reasonCodes: status.reasonCodes,
      ...baseMeta,
    };
  }

  private async requireUnit(
    householdId: string,
    unitId: string,
  ): Promise<UnitScope> {
    const unit = await this.repo.findUnitScope(householdId, unitId);
    if (!unit) {
      throw notFound(
        'PRODUCTION_UNIT_NOT_FOUND',
        'Không tìm thấy đơn vị sản xuất thuộc hộ.',
      );
    }
    return unit;
  }

  private async requireSite(householdId: string, siteId: string) {
    const site = await this.repo.findSiteScope(householdId, siteId);
    if (!site) {
      throw notFound('SITE_NOT_FOUND', 'Không tìm thấy khu vực thuộc hộ.');
    }
    return site;
  }
}

const DEFAULT_STANDARDS_KEYS_BY_DOMAIN = {
  CROP: DEFAULT_STANDARDS_KEY,
  LIVESTOCK: 'VIETGAP_LIVESTOCK_INTERNAL',
  AQUA: 'VIETGAP_AQUA_INTERNAL',
} as const;

function inferOutputTypeFromDomain(
  domain: 'CROP' | 'LIVESTOCK' | 'AQUA' | undefined,
): OutputType | undefined {
  if (domain === 'CROP') return 'PRODUCE';
  if (domain === 'AQUA') return 'AQUA';
  return undefined;
}

function inferSingleOutputType(
  product: ProductWithUses | null,
): OutputType | undefined {
  if (!product) return undefined;
  const types = [...new Set(product.targetUses.map((use) => use.outputType))];
  return types.length === 1 ? types[0] : undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
