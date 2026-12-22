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
  'vaccination',
] as const;

export type InputApplicationEventType =
  (typeof INPUT_APPLICATION_EVENT_TYPES)[number];

/** Species is VERIFIED only when resolved from the active reference catalog. */
export function speciesCatalogStatus(
  resolvedFromCatalog: boolean,
): 'VERIFIED' | 'UNVERIFIED' {
  return resolvedFromCatalog ? 'VERIFIED' : 'UNVERIFIED';
}

export interface CaptureSessionContext {
  farmId?: string;
  siteId?: string;
  unitId?: string;
  careTaskId?: string;
  screen?: string;
  conversationId?: string;
}

export { SAFETY_BLOCK_PATTERN } from '../../../shared/safety/safety-text.js';

export const INPUT_APPLICATION_PATTERN =
  /\b(phun|bon phan|phan bon|bon lot|bon thuc|bon goc|bon la|thuoc tru|thuoc bao ve|hoa chat|che pham sinh hoc)\b/;
