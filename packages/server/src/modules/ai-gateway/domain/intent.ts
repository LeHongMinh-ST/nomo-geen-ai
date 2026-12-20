export const CANONICAL_INTENTS = [
  'declare_farm_profile',
  'update_farm_profile',
  'onboarding_conversation',
  'update_household_profile',
  'create_crop_planting',
  'log_care_event',
  'record_input_application',
  'request_care_plan',
  'ask_question',
  'safety_check',
  'uncertain',
] as const;

export type CanonicalIntent = (typeof CANONICAL_INTENTS)[number];

export function isCanonicalIntent(value: string): value is CanonicalIntent {
  return (CANONICAL_INTENTS as readonly string[]).includes(value);
}
