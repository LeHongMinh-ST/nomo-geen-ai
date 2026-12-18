export const ASSISTANT_KINDS = [
  'ANSWER',
  'CLARIFY',
  'PROPOSAL',
  'BLOCKED',
] as const;

export type AssistantKind = (typeof ASSISTANT_KINDS)[number];

export type AssistantAnswerKind =
  'GROUNDED' | 'FALLBACK' | 'ESCALATE' | 'REFUSED';

export interface AssistantAnswer {
  text: string;
  citations: unknown[];
  answerKind: AssistantAnswerKind;
  modelVersion?: string;
  promptVersion?: string;
  kbVersion?: string;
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
}

export const ASSISTANT_POLICY_VERSION = 'assistant.mvp1.1';
export const ASSISTANT_CONTEXT_AUDIT_METADATA_KEY = 'contextVersion';
