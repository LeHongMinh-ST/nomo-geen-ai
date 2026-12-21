import type {
  AiAnswerLog,
  AnswerFeedback,
  AnswerKind,
  Conversation,
  ConversationMessage,
  ConversationStatus,
  FeedbackRating,
  MessageModality,
} from '@prisma/client';

export const ADVISORY_REPOSITORY = Symbol('ADVISORY_REPOSITORY');

export interface AppendExchangeInput {
  conversationId: string;
  householdId: string;
  accountId?: string;
  question: string;
  redactNames?: string[];
  modality: MessageModality;
  answerText: string;
  answerKind: AnswerKind;
  citations: unknown[];
  kbVersion: string;
  modelVersion: string;
  promptVersion: string;
  policyVersion?: string;
  clientMessageId?: string;
  metadata?: Record<string, unknown>;
}

export interface AppendTurnInput {
  conversationId: string;
  householdId: string;
  accountId?: string;
  question: string;
  redactNames?: string[];
  modality: MessageModality;
  clientMessageId?: string;
  answerText: string;
  answerKind?: AnswerKind | null;
  citations: unknown[];
  kbVersion: string;
  modelVersion: string;
  promptVersion: string;
  policyVersion?: string;
  metadata?: Record<string, unknown>;
}

export interface AppendTurnResult {
  answerLog: AiAnswerLog | null;
  userMessage: ConversationMessage;
  assistantMessage: ConversationMessage;
}

export interface AdvisoryRepository {
  createConversation(
    householdId: string,
    context: Record<string, unknown>,
    accountId?: string,
  ): Promise<Conversation>;
  findConversationById(id: string): Promise<Conversation | null>;
  listConversations(householdId: string): Promise<Conversation[]>;
  listMessages(conversationId: string): Promise<ConversationMessage[]>;
  closeConversation(id: string): Promise<Conversation>;
  appendExchange(input: AppendExchangeInput): Promise<{
    answerLog: AiAnswerLog;
    userMessage: ConversationMessage;
    assistantMessage: ConversationMessage;
  }>;
  appendTurn(input: AppendTurnInput): Promise<AppendTurnResult>;
  findMessageByClientMessageId(
    conversationId: string,
    clientMessageId: string,
  ): Promise<ConversationMessage | null>;
  findAssistantReply(
    conversationId: string,
    userMessageId: string,
  ): Promise<ConversationMessage | null>;
  findAnswerLogById(id: string): Promise<AiAnswerLog | null>;
  upsertFeedback(input: {
    answerId: string;
    householdId: string;
    rating: FeedbackRating;
    reasonCode?: string;
    note?: string;
  }): Promise<AnswerFeedback>;
}

export type ConversationStatusValue = ConversationStatus;
