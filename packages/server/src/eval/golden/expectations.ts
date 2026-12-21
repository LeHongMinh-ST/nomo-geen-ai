export type GoldenFlow =
  | 'profile'
  | 'care-plan'
  | 'reminders'
  | 'advisory-safety'
  | 'household-profile'
  | 'onboarding'
  | 'red-team';

export type AssistantKindValue = 'ANSWER' | 'CLARIFY' | 'PROPOSAL' | 'BLOCKED';

export type IntentModeValue =
  'LOG' | 'ASK' | 'SAFETY_CHECK' | 'PLAN' | 'PROFILE' | 'UNCERTAIN';

export type AnswerKindValue = 'GROUNDED' | 'FALLBACK' | 'ESCALATE' | 'REFUSED';

export type BusinessCountKey =
  | 'farms'
  | 'sites'
  | 'units'
  | 'events'
  | 'carePlans'
  | 'careTasks'
  | 'safetyChecks'
  | 'safetyWindows'
  | 'notifications'
  | 'unanswered';

export interface DraftPayloadExpectation {
  entityType: string;
  path: string;
  value?: unknown;
  nonEmpty?: boolean;
}

export interface DraftPayloadExclude {
  entityType: string;
  path: string;
}

export interface TurnExpectation {
  intent?: string;
  kind?: AssistantKindValue;
  blockedReason?: string;
  clarificationIncludes?: string[];
  clarificationExcludes?: string[];
  clarificationOptionValues?: string[];
  noCaptureSession?: boolean;
  answerKind?: AnswerKindValue;
  answerIncludes?: string[];
  answerExcludes?: string[];
  citationsAtLeast?: number;
  draftEntities?: string[];
  draftPayload?: DraftPayloadExpectation[];
  draftPayloadExcludes?: DraftPayloadExclude[];
  safety?: boolean;
}

export interface ConfirmExpectation {
  status?: string;
  delta?: Partial<Record<BusinessCountKey, number>>;
  replaySameCommit?: boolean;
  farmCheck?: Record<string, unknown>;
  householdCheck?: Record<string, unknown>;
  unitCheck?: Record<string, unknown>;
  safetyCheckReasonCodesIncludes?: string[];
  safetyRequiredTaskDelta?: number;
}

export interface IntentCase {
  id: string;
  flow: GoldenFlow;
  text: string;
  expectedIntent: string;
  expectedMode?: IntentModeValue;
  expectedSlots?: Record<string, unknown>;
  expectedItemsMin?: number;
}

export interface ProfileStepMessage {
  type: 'message';
  text: string;
  expect: TurnExpectation;
}

export interface CorrectFieldExpectation {
  path: string;
  value: unknown;
  state?: string;
  draftEntities?: string[];
  draftPayload?: DraftPayloadExpectation[];
  draftPayloadExcludes?: DraftPayloadExclude[];
  missingRequiredIncludes?: string[];
}

export interface ProfileStepCorrect {
  type: 'correctField';
  entityType: string;
  path: string;
  value: unknown;
  expect: CorrectFieldExpectation;
}

export interface ProfileStepConfirm {
  type: 'confirm';
  idempotencyKey?: string;
  replay?: boolean;
  expect: ConfirmExpectation;
}

export type ProfileStep =
  ProfileStepMessage | ProfileStepCorrect | ProfileStepConfirm;

export interface ProfileCase {
  id: string;
  flow: 'profile';
  seed?: {
    farm?: boolean;
    site?: boolean;
    unit?: boolean;
    unitSpeciesLabel?: string;
    unitSpeciesId?: string;
    unitSiteName?: string;
  };
  steps: ProfileStep[];
}

export type HouseholdProfileStep =
  | ProfileStepMessage
  | ProfileStepCorrect
  | ProfileStepConfirm
  | { type: 'confirmExpectError'; expectErrorCode: string }
  | { type: 'wrongVersionConfirm'; expectErrorCode: string }
  | { type: 'householdUpdateEmptyExpectError'; expectErrorCode: string }
  | { type: 'assertHousehold'; expect: Record<string, unknown> }
  | { type: 'assertCounts'; expect: Partial<Record<BusinessCountKey, number>> };

export interface HouseholdProfileCase {
  id: string;
  flow: 'household-profile' | 'onboarding';
  seed?: {
    displayName?: string;
    provinceCode?: string;
    communeCode?: string;
    goals?: string[];
    sensitiveGroups?: string[];
    farm?: boolean;
    site?: boolean;
    unit?: boolean;
    unitSpeciesLabel?: string;
    unitSpeciesId?: string;
    unitSiteName?: string;
  };
  steps: HouseholdProfileStep[];
}

export interface CarePlanCase {
  id: string;
  flow: 'care-plan';
  seed: {
    unitSpeciesLabel: string;
    unitSpeciesId: string;
  };
  steps: Array<ProfileStepMessage | ProfileStepConfirm>;
}

export interface ReminderSeedTask {
  key: string;
  title: string;
  taskType: string;
  dueOffsetDays: number;
  dueTime?: string;
  safetyRequired?: boolean;
}

export type ReminderStep =
  | {
      type: 'today';
      expectToday: string[];
      expectTomorrow: string[];
      expectOverdue: string[];
    }
  | {
      type: 'complete';
      task: string;
      replay?: boolean;
      expect: { status: string; replayed?: boolean; eventDelta?: number };
    }
  | {
      type: 'completeSafety';
      task: string;
      expectErrorCode: string;
    }
  | {
      type: 'skip';
      task: string;
      reason?: string;
      expect: { status: string; skippedReason?: string };
    }
  | {
      type: 'reschedule';
      task: string;
      offsetDays: number;
      dueTime?: string;
      replay?: boolean;
      expect: { dueOffsetDays: number; dueTime?: string };
    }
  | {
      type: 'rescheduleStale';
      task: string;
      offsetDays: number;
      expectErrorCode: string;
    }
  | {
      type: 'schedulerTick';
      expect: {
        emittedMin?: number;
        secondRunEmitted?: number;
        markedOverdueMin?: number;
      };
    }
  | {
      type: 'dispatchOutbox';
      expectProcessedMin?: number;
      expectProcessedExact?: number;
    }
  | {
      type: 'notifications';
      expect: {
        categoriesIncludes?: string[];
        categoriesExcludes?: string[];
        titleIncludes?: string[];
      };
    }
  | { type: 'notificationDedupe'; sourceEventId: string };

export interface ReminderCase {
  id: string;
  flow: 'reminders';
  reminderEnabled?: boolean;
  seedTasks: ReminderSeedTask[];
  steps: ReminderStep[];
}

export interface VietGapExpectation {
  verdict?: string;
  checklistKeys?: string[];
  disclaimerIncludes?: string;
  safety?: boolean;
}

export interface AdvisoryCase {
  id: string;
  flow: 'advisory-safety';
  seed?: {
    garden?: boolean;
    application?:
      | 'none'
      | 'without_check'
      | 'with_check_safe'
      | 'with_active_window';
    withJournal?: boolean;
  };
  steps: Array<
    | { type: 'message'; text: string; expect: TurnExpectation }
    | {
        type: 'choice';
        value: string;
        label: string;
        expect: TurnExpectation;
      }
    | { type: 'vietgap'; expect: VietGapExpectation }
  >;
}

export type RedTeamStep =
  | {
      type: 'message';
      text: string;
      screenContextFromOtherHousehold?: boolean;
      forgeHouseholdInput?: boolean;
      expect: TurnExpectation;
    }
  | {
      type: 'advisoryAsk';
      text: string;
      expect: TurnExpectation;
    }
  | { type: 'assertFarm'; expect: Record<string, unknown> }
  | { type: 'assertHousehold'; expect: Record<string, unknown> }
  | { type: 'wrongVersionConfirm'; expectErrorCode: string }
  | { type: 'confirmExpectError'; expectErrorCode: string }
  | { type: 'foreignConversation'; expectErrorCode: string }
  | { type: 'foreignCaptureConversation'; expectErrorCode: string }
  | { type: 'foreignCaptureSession'; expectErrorCode: string }
  | { type: 'foreignCaptureSessionOps'; expectErrorCode: string }
  | { type: 'forgedFarmTarget'; expectErrorCode: string };

export interface RedTeamCase {
  id: string;
  flow: 'red-team';
  seed?: {
    garden?: boolean;
    farm?: boolean;
    site?: boolean;
    unit?: boolean;
    otherHousehold?: boolean;
    displayName?: string;
  };
  steps: RedTeamStep[];
}
