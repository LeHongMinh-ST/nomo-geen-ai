import { Injectable } from '@nestjs/common';
import { type FeedbackRating, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/utils/uuid-v7.js';
import type {
  AdvisoryRepository,
  AppendExchangeInput,
} from '../domain/advisory.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaAdvisoryRepository implements AdvisoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  createConversation(householdId: string, context: Record<string, unknown>) {
    return this.prisma.conversation.create({
      data: {
        id: uuidv7(),
        householdId,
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
      orderBy: { createdAt: 'asc' },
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
          question: input.question,
          citations: json(input.citations),
          answerKind: input.answerKind,
          modelVersion: input.modelVersion,
          promptVersion: input.promptVersion,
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
