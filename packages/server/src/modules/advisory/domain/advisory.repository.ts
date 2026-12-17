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
  question: string;
  modality: MessageModality;
  answerText: string;
  answerKind: AnswerKind;
  citations: unknown[];
  kbVersion: string;
  modelVersion: string;
  promptVersion: string;
}

export interface AdvisoryRepository {
  createConversation(
    householdId: string,
    context: Record<string, unknown>,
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
