export const ALLOWED_CAPTURE_INTENTS = [
  'create_crop_planting',
  'log_care_event',
  'declare_farm_profile',
  'update_farm_profile',
  'onboarding_conversation',
  'update_household_profile',
  'request_care_plan',
  'record_input_application',
] as const;

export type CaptureIntentCode = (typeof ALLOWED_CAPTURE_INTENTS)[number];

export const CARE_EVENT_TYPES = [
  'watering',
  'weeding',
  'pruning',
  'manual_pest_removal',
  'observation',
] as const;

export type CareEventType = (typeof CARE_EVENT_TYPES)[number];

export const INPUT_APPLICATION_EVENT_TYPES = [
  'fertilizing',
  'pesticide_application',
] as const;

export type InputApplicationEventType =
  (typeof INPUT_APPLICATION_EVENT_TYPES)[number];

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

/** Species is VERIFIED only when resolved from the active reference catalog. */
export function speciesCatalogStatus(
  resolvedFromCatalog: boolean,
): 'VERIFIED' | 'UNVERIFIED' {
  return resolvedFromCatalog ? 'VERIFIED' : 'UNVERIFIED';
}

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

export interface CaptureSessionContext {
  farmId?: string;
  siteId?: string;
  unitId?: string;
  screen?: string;
  conversationId?: string;
}

export { SAFETY_BLOCK_PATTERN } from '../../../shared/utils/safety-text.js';

export const INPUT_APPLICATION_PATTERN =
  /\b(phun|bon phan|phan bon|bon|thuoc tru|thuoc bao ve|hoa chat|che pham sinh hoc)\b/;
