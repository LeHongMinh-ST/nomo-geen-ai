import type { EventSource, EventType, SiteType } from '@prisma/client';

export interface BundleDraft {
  id: string;
  entityType: 'SITE' | 'PRODUCTION_UNIT' | 'EVENT_LOG' | 'FARM_PROFILE';
  operation: 'CREATE' | 'UPDATE';
  targetId?: string;
  baseVersion?: number;
  payload: Record<string, unknown>;
  fieldProvenance: unknown[];
}

export interface CommitBundleInput {
  sessionId: string;
  householdId: string;
  actorId: string;
  source: EventSource;
  location: { provinceCode: string; communeCode: string };
  drafts: BundleDraft[];
}

export interface CreatedRef {
  draftId: string;
  entityType: 'SITE' | 'PRODUCTION_UNIT' | 'EVENT_LOG' | 'FARM_PROFILE';
  id: string;
}

export interface EventPayload {
  note?: string;
  [key: string]: unknown;
}

export interface FarmRecordEvent {
  id: string;
  unitId: string | null;
  siteId: string | null;
  eventType: EventType;
  occurredAt: Date;
  timePrecision: string;
  source: EventSource;
  payload: unknown;
  correctsEventId: string | null;
  createdAt: Date;
}

export interface SiteSummary {
  id: string;
  farmId: string;
  type: SiteType;
  name: string;
  areaM2: number | null;
  status: string;
}
