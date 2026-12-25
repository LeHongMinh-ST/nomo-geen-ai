import type { QuotaState } from '../../billing/domain/quota.types.js';

export const ASSISTANT_KINDS = [
  'ANSWER',
  'CLARIFY',
  'PROPOSAL',
  'BLOCKED',
] as const;

export type AssistantKind = (typeof ASSISTANT_KINDS)[number];

export const ASSISTANT_MODALITIES = ['TEXT', 'VOICE', 'CHIP'] as const;
export type AssistantModality = (typeof ASSISTANT_MODALITIES)[number];

export interface AssistantScreenContext {
  screen?: string;
  farmId?: string;
  siteId?: string;
  unitId?: string;
  speciesId?: string;
}

export interface AssistantChoiceInput {
  value: string;
  label?: string;
}

export interface SendAssistantMessageInput {
  conversationId?: string;
  captureSessionId?: string;
  clientMessageId?: string;
  text?: string;
  transcript?: string;
  modality?: AssistantModality;
  screenContext?: AssistantScreenContext;
  choice?: AssistantChoiceInput;
}

export type AssistantAnswerKind =
  'GROUNDED' | 'FALLBACK' | 'ESCALATE' | 'REFUSED';

export interface AssistantAnswer {
  text: string;
  citations: unknown[];
  answerKind: AssistantAnswerKind;
  modelVersion?: string;
  promptVersion?: string;
  kbVersion?: string;
  quota?: QuotaState;
}

export interface AssistantClarification {
  question: string;
  options: Array<{ value: string; label: string }>;
}

export interface AssistantResponse {
  kind: AssistantKind;
  conversationId: string;
  messageId?: string;
  answerId?: string;
  answer?: AssistantAnswer;
  clarification?: AssistantClarification;
  captureSessionId?: string;
  draftVersion?: number;
  blockedReason?: string;
  policyVersion?: string;
  /** Text read from household records alongside a draft/question. */
  readAnswer?: AssistantAnswer;
  understanding?: {
    heard: string;
    understood: string;
    corrections: Array<{ from: string; to: string }>;
    unit?: { label: string; source: 'TEXT' | 'CONTEXT' };
  };
}

/** Closed set of guardrail reason codes stored in message metadata. */
export type GuardReason =
  | 'PRESCRIPTION'
  | 'RATE_LIMITED'
  | 'BAD_ARGUMENTS'
  | 'OVER_BUDGET'
  | 'NOT_HEARD'
  | 'NOT_DONE_YET'
  | 'NOT_ALLOWED'
  | 'UNKNOWN_UNIT'
  | 'UNSAVED_SPRAY'
  | 'UNSAFE_OUTPUT'
  | 'DUPLICATE'
  | 'AMBIGUOUS_QUOTE'
  | 'NOT_AN_OPTION'
  | 'NO_DRAFT'
  | 'UNREADABLE'
  | 'ASK_ITEM'
  | 'UNSUPPORTED_FIELD';

export const ASSISTANT_POLICY_VERSION = 'assistant.mvp1.1';
export const ASSISTANT_CONTEXT_AUDIT_METADATA_KEY = 'contextVersion';
