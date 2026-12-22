import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import {
  DIAGNOSIS_HEALTH_READ_PORT,
  type DiagnosisHealthReadPort,
} from '../../diagnosis/domain/diagnosis-health.port.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import type {
  CommitBundleInput,
  CreatedRef,
} from '../domain/farm-records.contract.js';
import { summarizeHarvests } from '../domain/harvest.js';
import { PrismaFarmRecordsRepository } from '../infrastructure/prisma-farm-records.repository.js';

@Injectable()
export class FarmRecordsService {
  constructor(
    private readonly repo: PrismaFarmRecordsRepository,
    @Inject(DIAGNOSIS_HEALTH_READ_PORT)
    private readonly diagnosisHealth: DiagnosisHealthReadPort,
    @Optional() private readonly carePlanning?: CarePlanningService,
    @Optional() private readonly safetyDecision?: SafetyDecisionService,
  ) {}

  commitCaptureBundle(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
  ): Promise<CreatedRef[]> {
    return this.repo.commitBundle(tx, input);
  }

  async getProfile(householdId: string) {
    const profile = await this.repo.getProfile(householdId);
    const health = await this.diagnosisHealth.getHouseholdHealth(householdId);
    const units = (profile.sites ?? []).flatMap((site) => site.units ?? []);
    const unitIds = units.map((unit) => unit.id);
    const [planContext, safetyState, growth, harvests, standards] =
      await Promise.all([
        this.carePlanning &&
        typeof this.carePlanning.getActivePlanContext === 'function'
          ? this.carePlanning.getActivePlanContext(householdId, unitIds)
          : Promise.resolve(null),
        this.safetyDecision &&
        typeof this.safetyDecision.getLatestSafetyState === 'function'
          ? this.safetyDecision.getLatestSafetyState(householdId, unitIds)
          : Promise.resolve(null),
        this.carePlanning?.describeGrowth?.(householdId, unitIds) ?? [],
        this.repo.listHarvestEvents(householdId),
        this.safetyDecision?.getLatestStandards?.(householdId, unitIds) ?? [],
      ]);
    const planTasks = (planContext?.upcomingTasks ?? []).map(
      (task: Record<string, unknown>) => ({
        id: task.id,
        code: task.taskType,
        title: task.title,
        status: task.status,
        dueOn: task.dueDate,
        safetyRequired: task.safetyRequired,
        unitId: task.unitId,
        completedEventId: task.completedEventId ?? null,
      }),
    );
    const planAvailable =
      Boolean(planContext) && planContext?.available !== false;
    const safetyAvailable =
      Boolean(safetyState) && safetyState?.available !== false;
    return {
      ...profile,
      health,
      growth,
      harvest: {
        units: summarizeHarvests(harvests, units),
      },
      plan:
        planAvailable && planContext
          ? {
              available: true,
              items: planTasks,
              activePlan: planContext.activePlan ?? null,
              activePlans: planContext.activePlans ?? [],
              tasks: planTasks,
            }
          : {
              available: false,
              items: [],
              activePlan: null,
              activePlans: [],
              tasks: [],
            },
      safety: safetyAvailable
        ? {
            available: true,
            profile: profile.safety?.profile ?? null,
            items: [],
            windows: safetyState?.windows ?? [],
            latestCheck: safetyState?.latestCheck ?? null,
            standards,
          }
        : {
            available: false,
            profile: profile.safety?.profile ?? null,
            items: [],
            windows: [],
            latestCheck: null,
          },
    };
  }

  patchProfile(
    householdId: string,
    actorId: string,
    input: { profileVersion: number } & object,
  ) {
    return this.repo.patchProfile(
      householdId,
      actorId,
      input as unknown as Record<string, unknown> & { profileVersion: number },
    );
  }

  findProfileFarm(householdId: string, farmId?: string) {
    return this.repo.findProfileFarm(householdId, farmId);
  }

  patchUnit(householdId: string, unitId: string, input: object) {
    return this.repo.patchUnit(
      householdId,
      unitId,
      input as Record<string, unknown>,
    );
  }

  patchSite(householdId: string, siteId: string, input: object) {
    return this.repo.patchSite(
      householdId,
      siteId,
      input as Record<string, unknown>,
    );
  }

  listFarms(householdId: string) {
    return this.repo.listFarms(householdId);
  }

  createFarm(
    householdId: string,
    input: {
      displayName: string;
      type?: 'GARDEN' | 'HOUSEHOLD' | 'OTHER';
      provinceCode?: string;
      communeCode?: string;
    },
  ) {
    return this.repo.createFarm(householdId, input);
  }

  listSites(householdId: string) {
    return this.repo.listSites(householdId);
  }

  listUnits(householdId: string) {
    return this.repo.listUnits(householdId);
  }

  listEvents(
    householdId: string,
    filters: { unitId?: string; siteId?: string },
  ) {
    return this.repo.listEvents(householdId, filters);
  }

  correctEvent(
    householdId: string,
    actorId: string,
    eventId: string,
    body: Record<string, unknown>,
  ) {
    return this.repo.correctEvent(householdId, actorId, eventId, body);
  }
}
