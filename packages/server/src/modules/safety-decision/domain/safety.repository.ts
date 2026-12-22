import type {
  EventLog,
  OutputType,
  Prisma,
  ProductTargetUse,
  SafetyCheck,
  SafetyCheckType,
  SafetyWindow,
  SafetyWindowStatus,
  StandardsCriteria,
} from '@prisma/client';

export const SAFETY_REPOSITORY = Symbol('SAFETY_REPOSITORY');

export interface UnitScope {
  id: string;
  speciesId: string | null;
  speciesLabel: string;
  domain: 'CROP' | 'LIVESTOCK' | 'AQUA';
  siteId: string;
  site: {
    id: string;
    farmId: string;
    name: string;
  };
}

export interface SiteScope {
  id: string;
  farmId: string;
}

export interface HouseholdUnit {
  id: string;
  speciesId: string | null;
  speciesLabel: string;
  domain: 'CROP' | 'LIVESTOCK' | 'AQUA';
  siteId: string;
  site: { id: string; name: string };
}

export interface CreateSafetyCheckInput {
  id: string;
  householdId: string;
  unitId?: string | null;
  siteId?: string | null;
  checkType: SafetyCheckType;
  actionType?: string | null;
  verdict: SafetyCheck['verdict'];
  dataCompleteness: number;
  reasonCodes: string[];
  details: unknown;
  inputSnapshot: unknown;
  evidenceRefs: unknown;
  rulePackVersion: string;
  policyVersion: string;
  productKey?: string | null;
  productVersion?: number | null;
  criteriaKey?: string | null;
  criteriaVersion?: number | null;
  sourceEventId?: string | null;
  createdBy: string;
  createdAt?: Date;
}

export interface CreateSafetyWindowInput {
  id: string;
  householdId: string;
  unitId: string;
  sourceEventId: string;
  outputType: OutputType;
  productKey: string;
  productVersion: number;
  withholdDays: number;
  appliedAt: Date;
  safeFrom: Date;
  status?: SafetyWindowStatus;
  policyVersion: string;
  supersedesId?: string | null;
  createdAt?: Date;
}

export interface SafetyRepository {
  findProductByKey(
    productKey: string,
    version?: number,
  ): Promise<Prisma.ProductGetPayload<{
    include: { targetUses: true };
  }> | null>;
  findStandardsCriteria(
    key: string,
    version?: number,
  ): Promise<StandardsCriteria | null>;
  findUnitScope(householdId: string, unitId: string): Promise<UnitScope | null>;
  findSiteScope(householdId: string, siteId: string): Promise<SiteScope | null>;
  listHouseholdUnits(householdId: string): Promise<HouseholdUnit[]>;
  createSafetyCheck(
    input: CreateSafetyCheckInput,
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyCheck>;
  createSafetyWindow(
    input: CreateSafetyWindowInput,
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyWindow>;
  listWindows(
    householdId: string,
    filters: { unitId?: string; siteId?: string; outputType?: OutputType },
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyWindow[]>;
  expireWindows(
    householdId: string,
    now: Date,
    filters: { unitId?: string; siteId?: string; outputType?: OutputType },
    tx?: Prisma.TransactionClient,
  ): Promise<number>;
  listEventsForScope(
    householdId: string,
    filters: { unitId?: string; siteId?: string; inputOnly?: boolean },
    tx?: Prisma.TransactionClient,
  ): Promise<EventLog[]>;
  findEventById(householdId: string, eventId: string): Promise<EventLog | null>;
  findCheckById(
    householdId: string,
    checkId: string,
  ): Promise<SafetyCheck | null>;
  listChecksBySourceEventIds(
    householdId: string,
    eventIds: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyCheck[]>;
  listWindowsBySourceEventIds(
    householdId: string,
    eventIds: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<SafetyWindow[]>;
  listLatestChecks(
    householdId: string,
    filters: {
      unitId?: string;
      siteId?: string;
      checkType?: SafetyCheckType;
      limit?: number;
    },
  ): Promise<SafetyCheck[]>;
  listTargetUseSnapshot(productId: string): Promise<ProductTargetUse[]>;
}

export type { SafetyCheck, SafetyWindow };
