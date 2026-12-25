import { Injectable } from '@nestjs/common';
import { type FeedbackRating, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { redactPii } from '../../../shared/safety/redact.js';
import type {
  AdvisoryRepository,
  AppendExchangeInput,
  AppendTurnInput,
} from '../domain/advisory.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaAdvisoryRepository implements AdvisoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  createConversation(
    householdId: string,
    context: Record<string, unknown>,
    accountId?: string,
  ) {
    return this.prisma.conversation.create({
      data: {
        id: uuidv7(),
        householdId,
        accountId: accountId ?? null,
        context: json(context),
      },
    });
  }

  findConversationById(id: string) {
    return this.prisma.conversation.findUnique({ where: { id } });
  }

  listConversations(householdId: string) {
    return this.prisma.conversation.findMany({
      where: { householdId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  listMessages(conversationId: string) {
    return this.prisma.conversationMessage.findMany({
      where: { conversationId },
      // A question and its answer are often saved within one millisecond.
      orderBy: [{ createdAt: 'asc' }, { role: 'asc' }],
    });
  }

  closeConversation(id: string) {
    return this.prisma.conversation.update({
      where: { id },
      data: { status: 'CLOSED' },
    });
  }

  async appendExchange(input: AppendExchangeInput) {
    return this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.findUniqueOrThrow({
        where: { id: input.conversationId },
      });
      if (conversation.status === 'CLOSED') {
        throw new Error('CONVERSATION_CLOSED');
      }
      const answerLog = await tx.aiAnswerLog.create({
        data: {
          id: uuidv7(),
          conversationId: input.conversationId,
          householdId: input.householdId,
          accountId: input.accountId ?? null,
          question: redactPii(input.question, { names: input.redactNames }),
          citations: json(input.citations),
          answerKind: input.answerKind,
          modelVersion: input.modelVersion,
          promptVersion: input.promptVersion,
          policyVersion: input.policyVersion ?? null,
          kbVersion: input.kbVersion,
        },
      });
      const userMessage = await tx.conversationMessage.create({
        data: {
          id: uuidv7(),
          conversationId: input.conversationId,
          role: 'USER',
          content: input.question,
          modality: input.modality,
          clientMessageId: input.clientMessageId ?? null,
        },
      });
      const assistantMessage = await tx.conversationMessage.create({
        data: {
          id: uuidv7(),
          conversationId: input.conversationId,
          role: 'ASSISTANT',
          content: input.answerText,
          modality: 'TEXT',
          citations: json(input.citations),
          answerLogId: answerLog.id,
          metadata: json({
            ...input.metadata,
            replyToMessageId: userMessage.id,
            answerKind: input.answerKind,
            modelVersion: input.modelVersion,
            promptVersion: input.promptVersion,
            kbVersion: input.kbVersion,
          }),
        },
      });
      await tx.conversation.update({
        where: { id: input.conversationId },
        data: { updatedAt: new Date() },
      });
      return { answerLog, userMessage, assistantMessage };
    });
  }

  async appendTurn(input: AppendTurnInput) {
    return this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.findUniqueOrThrow({
        where: { id: input.conversationId },
      });
      if (conversation.status === 'CLOSED') {
        throw new Error('CONVERSATION_CLOSED');
      }
      const userMessage = await tx.conversationMessage.create({
        data: {
          id: uuidv7(),
          conversationId: input.conversationId,
          role: 'USER',
          content: input.question,
          modality: input.modality,
          clientMessageId: input.clientMessageId ?? null,
        },
      });
      const answerLog = input.answerKind
        ? await tx.aiAnswerLog.create({
            data: {
              id: uuidv7(),
              conversationId: input.conversationId,
              householdId: input.householdId,
              accountId: input.accountId ?? null,
              question: redactPii(input.question, { names: input.redactNames }),
              citations: json(input.citations),
              answerKind: input.answerKind,
              modelVersion: input.modelVersion,
              promptVersion: input.promptVersion,
              policyVersion: input.policyVersion ?? null,
              kbVersion: input.kbVersion,
            },
          })
        : null;
      const assistantMessage = await tx.conversationMessage.create({
        data: {
          id: uuidv7(),
          conversationId: input.conversationId,
          role: 'ASSISTANT',
          content: input.answerText,
          modality: 'TEXT',
          citations: json(input.citations),
          answerLogId: answerLog?.id ?? null,
          metadata: json({
            ...input.metadata,
            replyToMessageId: userMessage.id,
            ...(input.answerKind ? { answerKind: input.answerKind } : {}),
            modelVersion: input.modelVersion,
            promptVersion: input.promptVersion,
            kbVersion: input.kbVersion,
          }),
        },
      });
      await tx.conversation.update({
        where: { id: input.conversationId },
        data: { updatedAt: new Date() },
      });
      return { answerLog, userMessage, assistantMessage };
    });
  }

  findMessageByClientMessageId(
    conversationId: string,
    clientMessageId: string,
  ) {
    return this.prisma.conversationMessage.findFirst({
      where: { conversationId, clientMessageId },
    });
  }

  findAssistantReply(conversationId: string, userMessageId: string) {
    return this.prisma.conversationMessage.findFirst({
      where: {
        conversationId,
        role: 'ASSISTANT',
        metadata: { path: ['replyToMessageId'], equals: userMessageId },
      },
    });
  }

  findAnswerLogById(id: string) {
    return this.prisma.aiAnswerLog.findUnique({ where: { id } });
  }

  upsertFeedback(input: {
    answerId: string;
    householdId: string;
    rating: FeedbackRating;
    reasonCode?: string;
    note?: string;
  }) {
    return this.prisma.answerFeedback.upsert({
      where: {
        answerId_householdId: {
          answerId: input.answerId,
          householdId: input.householdId,
        },
      },
      create: {
        id: uuidv7(),
        answerId: input.answerId,
        householdId: input.householdId,
        rating: input.rating,
        reasonCode: input.reasonCode,
        note: input.note,
      },
      update: {
        rating: input.rating,
        reasonCode: input.reasonCode,
        note: input.note,
      },
    });
  }
}
