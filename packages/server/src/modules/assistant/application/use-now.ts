import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES } from '../../../shared/household/household-profile.js';
import type { TurnCharge } from '../../billing/domain/quota.types.js';
import {
  ASSISTANT_POLICY_VERSION,
  type AssistantScreenContext,
} from '../domain/assistant.types.js';
import type { SessionContext } from '../domain/follow-up.js';
import {
  type AdvisoryRequest,
  asRecord,
  type CoreAnswer,
  type RoutedAnswer,
} from './assistant-reply-support.js';

export const USE_NOW_SKIP_OPTIONS = [
  { value: 'tra_loi_luon', label: 'Trả lời luôn' },
];
export const USE_NOW_INTERRUPT_INTENTS = new Set([
  'safety_check',
  'request_care_plan',
  'onboarding_conversation',
  'update_household_profile',
  'declare_farm_profile',
  'update_farm_profile',
  'update_production_unit',
  'reschedule_care_task',
]);

export interface UseNowState {
  originalQuestion: string;
  answers: string[];
  pendingQuestion: number;
}

/** The "Trả lời luôn" questions still open, read off the last reply. */
export function pendingUseNow({
  messages,
}: SessionContext): UseNowState | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== 'ASSISTANT') continue;
    const metadata = asRecord(message.metadata);
    const state = asRecord(metadata.useNow);
    if (
      typeof state.originalQuestion === 'string' &&
      typeof state.pendingQuestion === 'number'
    ) {
      return {
        originalQuestion: state.originalQuestion,
        pendingQuestion: state.pendingQuestion,
        answers: Array.isArray(state.answers)
          ? state.answers.map((answer) => String(answer))
          : [],
      };
    }
    return null;
  }
  return null;
}

/** Takes one reply: asks the next question, or answers after the last one. */
export async function advanceUseNow(
  advise: (request: AdvisoryRequest) => Promise<RoutedAnswer>,
  input: {
    actor: AuthenticatedActor;
    conversationId: string;
    text: string;
    state: UseNowState;
    snapshot: ContextSnapshot;
    screenContext?: AssistantScreenContext;
    captureSessionId?: string;
    requestedUnitId?: string;
    requestedSiteId?: string;
    charge?: TurnCharge;
  },
): Promise<{
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  useNowState?: UseNowState;
}> {
  const answers = [...input.state.answers, input.text.trim()];
  const questionLimit = Math.min(
    HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.q_max,
    HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.questions.length,
  );
  const nextQuestion = input.state.pendingQuestion + 1;
  if (nextQuestion < questionLimit) {
    return {
      core: {
        kind: 'CLARIFY',
        policyVersion: ASSISTANT_POLICY_VERSION,
        clarification: {
          question:
            HOUSEHOLD_PROFILE_USE_NOW_TEMPLATES.questions[nextQuestion] ?? '',
          options: USE_NOW_SKIP_OPTIONS,
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-use-now.v1',
      kbVersion: 'none',
      useNowState: {
        originalQuestion: input.state.originalQuestion,
        answers,
        pendingQuestion: nextQuestion,
      },
    };
  }
  return answerWithUseNowContext(advise, {
    actor: input.actor,
    conversationId: input.conversationId,
    originalQuestion: input.state.originalQuestion,
    answers,
    snapshot: input.snapshot,
    screenContext: input.screenContext,
    captureSessionId: input.captureSessionId,
    requestedUnitId: input.requestedUnitId,
    requestedSiteId: input.requestedSiteId,
    charge: input.charge,
  });
}

export async function answerWithUseNowContext(
  advise: (request: AdvisoryRequest) => Promise<RoutedAnswer>,
  input: {
    actor: AuthenticatedActor;
    conversationId: string;
    originalQuestion: string;
    answers: string[];
    snapshot: ContextSnapshot;
    screenContext?: AssistantScreenContext;
    captureSessionId?: string;
    requestedUnitId?: string;
    requestedSiteId?: string;
    charge?: TurnCharge;
  },
): Promise<{
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  useNowState?: UseNowState;
}> {
  const question =
    input.answers.length > 0
      ? `${input.originalQuestion}\nNgữ cảnh từ người dùng: ${input.answers.join('; ')}`
      : input.originalQuestion;
  const routed = await advise({
    actor: input.actor,
    conversationId: input.conversationId,
    question,
    screenContext: input.screenContext,
    snapshot: input.snapshot,
    captureSessionId: input.captureSessionId,
    requestedUnitId: input.requestedUnitId,
    requestedSiteId: input.requestedSiteId,
    charge: input.charge,
  });
  if (routed.core.answer?.quota) return routed;
  if (
    routed.core.kind === 'ANSWER' &&
    routed.core.answer?.answerKind === 'GROUNDED'
  ) {
    routed.core.answer = {
      ...routed.core.answer,
      text: `${routed.core.answer.text}\n\nBạn kể đang trồng hoặc nuôi gì để mình tư vấn sát hơn nhé.`,
    };
  }
  return routed;
}
