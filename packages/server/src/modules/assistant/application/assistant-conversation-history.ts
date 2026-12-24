import type { AdvisoryRepository } from '../../advisory/domain/advisory.repository.js';
import type { AssistantResponse } from '../domain/assistant.types.js';
import { smallTalk } from '../domain/spoken-command.js';
import { asRecord } from './assistant-reply-support.js';

/** Reads past turns for idempotent replay and follow-up context. */
export class AssistantConversationHistory {
  constructor(private readonly repo: AdvisoryRepository) {}

  async findPreviousUserText(
    conversationId: string,
  ): Promise<string | undefined> {
    const messages = await this.repo.listMessages(conversationId);
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (
        message &&
        message.role === 'USER' &&
        typeof message.content === 'string' &&
        message.content.trim() &&
        smallTalk(message.content) !== 'REPEAT'
      ) {
        return message.content.trim();
      }
    }
    return undefined;
  }

  async replayIfPresent(
    conversationId: string,
    clientMessageId: string,
  ): Promise<AssistantResponse | null> {
    const userMessage = await this.repo.findMessageByClientMessageId(
      conversationId,
      clientMessageId,
    );
    if (!userMessage) return null;
    const assistantMessage = await this.repo.findAssistantReply(
      conversationId,
      userMessage.id,
    );
    if (!assistantMessage) return null;
    const metadata = asRecord(assistantMessage.metadata);
    const stored = asRecord(
      metadata.assistantResponse,
    ) as Partial<AssistantResponse>;
    if (!stored.kind) {
      return {
        kind: 'ANSWER',
        conversationId,
        messageId: assistantMessage.id,
        ...(assistantMessage.answerLogId
          ? { answerId: assistantMessage.answerLogId }
          : {}),
        answer: {
          text: assistantMessage.content,
          citations: Array.isArray(assistantMessage.citations)
            ? assistantMessage.citations
            : [],
          answerKind: 'FALLBACK',
        },
      };
    }
    return {
      ...(stored as AssistantResponse),
      conversationId,
      messageId: assistantMessage.id,
      ...(assistantMessage.answerLogId
        ? { answerId: assistantMessage.answerLogId }
        : {}),
    };
  }
}
