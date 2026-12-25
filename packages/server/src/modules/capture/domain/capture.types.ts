export const ALLOWED_CAPTURE_INTENTS = [
  'create_crop_planting',
  'log_care_event',
  'declare_farm_profile',
  'update_farm_profile',
  'onboarding_conversation',
  'update_household_profile',
  'request_care_plan',
  'record_input_application',
  'update_production_unit',
  'reschedule_care_task',
  'record_harvest',
] as const;

export type CaptureIntentCode = (typeof ALLOWED_CAPTURE_INTENTS)[number];

export const CARE_EVENT_TYPES = [
  'watering',
  'weeding',
  'pruning',
  'manual_pest_removal',
  'observation',
  'feeding',
  'weighing',
  'water_quality_check',
] as const;

export type CareEventType = (typeof CARE_EVENT_TYPES)[number];

export const CARE_LABEL: Record<string, string> = {
  watering: 'tưới nước',
  weeding: 'làm cỏ',
  pruning: 'tỉa cành/lá',
  manual_pest_removal: 'bắt sâu thủ công',
  observation: 'quan sát',
  feeding: 'cho ăn',
  weighing: 'cân mẫu',
  water_quality_check: 'đo nước',
};

export const INPUT_APPLICATION_EVENT_TYPES = [
  'fertilizing',
  'pesticide_application',
  'vaccination',
] as const;

export type InputApplicationEventType =
  (typeof INPUT_APPLICATION_EVENT_TYPES)[number];

/** Species is VERIFIED only when resolved from the active reference catalog. */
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
