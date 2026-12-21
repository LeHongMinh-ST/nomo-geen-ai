import { Inject, Injectable } from '@nestjs/common';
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
import { PrismaFarmRecordsRepository } from '../infrastructure/prisma-farm-records.repository.js';

@Injectable()
export class FarmRecordsService {
  constructor(
    private readonly repo: PrismaFarmRecordsRepository,
    @Inject(DIAGNOSIS_HEALTH_READ_PORT)
    private readonly diagnosisHealth: DiagnosisHealthReadPort,
    private readonly carePlanning: CarePlanningService,
    private readonly safety: SafetyDecisionService,
  ) {}

  commitCaptureBundle(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
  ): Promise<CreatedRef[]> {
    return this.repo.commitBundle(tx, input);
  }

  async getProfile(householdId: string) {
    const [profile, health, plans, safetyStatus] = await Promise.all([
      this.repo.getProfile(householdId),
      this.diagnosisHealth.getHouseholdHealth(householdId),
      this.carePlanning.listPlans(householdId),
      this.safety.getStatus({ householdId }, {}),
    ]);
    const activePlans = plans.items.filter((plan) => plan.status === 'ACTIVE');
    return {
      ...profile,
      plan: {
        available: true,
        items: activePlans,
      },
      safety: {
        available: true,
        profile: profile.safety.profile,
        status: safetyStatus,
        items: safetyStatus.windows,
      },
      health,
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
