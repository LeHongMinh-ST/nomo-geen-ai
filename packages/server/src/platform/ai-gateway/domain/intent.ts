export const CANONICAL_INTENTS = [
  'declare_farm_profile',
  'update_farm_profile',
  'onboarding_conversation',
  'update_household_profile',
  'create_crop_planting',
  'update_production_unit',
  'log_care_event',
  'record_input_application',
  'request_care_plan',
  'reschedule_care_task',
  'record_harvest',
  'ask_question',
  'safety_check',
  'uncertain',
] as const;

export type CanonicalIntent = (typeof CANONICAL_INTENTS)[number];

export function isCanonicalIntent(value: string): value is CanonicalIntent {
  return (CANONICAL_INTENTS as readonly string[]).includes(value);
}

/** Row-level routing mode: separates logging/planning/profile from Q&A. */
export const INTENT_MODES = [
  'LOG',
  'ASK',
  'SAFETY_CHECK',
  'PLAN',
  'PROFILE',
  'UNCERTAIN',
] as const;

export type IntentMode = (typeof INTENT_MODES)[number];

export function isIntentMode(value: unknown): value is IntentMode {
  return (
    typeof value === 'string' &&
    (INTENT_MODES as readonly string[]).includes(value)
  );
}
