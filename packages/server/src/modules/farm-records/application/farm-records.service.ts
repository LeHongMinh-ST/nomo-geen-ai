import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  CommitBundleInput,
  CreatedRef,
} from '../domain/farm-records.contract.js';
import { PrismaFarmRecordsRepository } from '../infrastructure/prisma-farm-records.repository.js';

@Injectable()
export class FarmRecordsService {
  constructor(private readonly repo: PrismaFarmRecordsRepository) {}

  commitCaptureBundle(
    tx: Prisma.TransactionClient,
    input: CommitBundleInput,
  ): Promise<CreatedRef[]> {
    return this.repo.commitBundle(tx, input);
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
