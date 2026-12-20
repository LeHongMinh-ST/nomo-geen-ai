export const FIELD_SOURCES = [
  'user_voice',
  'user_text',
  'user_chip',
  'user_skip',
  'photo_ocr',
  'context',
  'default',
] as const;

export type FieldSource = (typeof FIELD_SOURCES)[number];

export const FIELD_STATUSES = [
  'auto',
  'confirmed',
  'approx',
  'deferred',
  'rejected',
  'unknown',
] as const;

export type FieldStatus = (typeof FIELD_STATUSES)[number];

export interface FieldProvenance {
  path: string;
  rawValue?: unknown;
  value: unknown;
  source: FieldSource;
  status: FieldStatus;
  confidence?: number;
}

export interface CaptureDraftInput {
  id?: string;
  operation: 'CREATE' | 'UPDATE';
  entityType:
    | 'SITE'
    | 'PRODUCTION_UNIT'
    | 'EVENT_LOG'
    | 'FARM_PROFILE'
    | 'HOUSEHOLD_PROFILE'
    | 'CARE_PLAN';
  targetId?: string;
  baseVersion?: number;
  payload: Record<string, unknown>;
  fieldProvenance: FieldProvenance[];
  missingRequired: string[];
  missingRecommended: string[];
  warnings: string[];
  status: 'DRAFT' | 'AWAITING_CONFIRM' | 'COMMITTED' | 'DISCARDED' | 'EXPIRED';
}
