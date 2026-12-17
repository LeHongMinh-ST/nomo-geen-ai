import { Inject, Injectable } from '@nestjs/common';
import type { FeedbackRating, MessageModality } from '@prisma/client';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import type { LlmPort } from '../../ai-gateway/domain/ai.ports.js';
import { LLM_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { KnowledgeService } from '../../knowledge/application/knowledge.service.js';
import { ReferenceCatalogService } from '../../knowledge/application/reference-catalog.service.js';
import type { KnowledgeSearchPort } from '../../knowledge/domain/knowledge-search.port.js';
import { KNOWLEDGE_SEARCH_PORT } from '../../knowledge/domain/knowledge-search.port.js';
import {
  ADVISORY_REPOSITORY,
  type AdvisoryRepository,
} from '../domain/advisory.repository.js';
import {
  ACTION_ESCALATE_ANSWER,
  classifyQuestion,
  FALLBACK_ANSWER,
  SAFETY_REFUSAL_ANSWER,
  validateGroundedAnswer,
} from '../domain/advisory-policy.js';

export interface AskQuestionInput {
  question: string;
  conversationId?: string;
  speciesId?: string;
  screen?: string;
  modality?: MessageModality;
}

@Injectable()
export class AdvisoryService {
  constructor(
    @Inject(ADVISORY_REPOSITORY)
    private readonly repo: AdvisoryRepository,
    private readonly households: HouseholdService,
    private readonly knowledge: KnowledgeService,
    @Inject(KNOWLEDGE_SEARCH_PORT)
    private readonly search: KnowledgeSearchPort,
    private readonly catalog: ReferenceCatalogService,
    @Inject(LLM_PORT)
    private readonly llm: LlmPort,
  ) {}

  async ask(actor: { householdId: string }, input: AskQuestionInput) {
    const question = input.question.trim();
    if (!question) {
      throw badRequest('QUESTION_REQUIRED', 'Câu hỏi không được để trống.');
    }
    const { household } = await this.households.getHousehold(actor.householdId);

    let conversation = input.conversationId
      ? await this.repo.findConversationById(input.conversationId)
      : null;
    if (input.conversationId) {
      if (!conversation || conversation.householdId !== actor.householdId) {
        throw notFound(
          'CONVERSATION_NOT_FOUND',
          'Không tìm thấy cuộc trò chuyện.',
        );
      }
      if (conversation.status === 'CLOSED') {
        throw badRequest('CONVERSATION_CLOSED', 'Cuộc trò chuyện đã đóng.');
      }
    } else {
      conversation = await this.repo.createConversation(actor.householdId, {
        screen: input.screen,
        speciesId: input.speciesId,
        location: {
          provinceCode: household.provinceCode,
          communeCode: household.communeCode,
        },
      });
    }

    const route = classifyQuestion(question);
    const modality: MessageModality = input.modality ?? 'TEXT';

    if (route === 'SAFETY' || route === 'ACTION') {
      const answerText =
        route === 'SAFETY' ? SAFETY_REFUSAL_ANSWER : ACTION_ESCALATE_ANSWER;
      const saved = await this.repo.appendExchange({
        conversationId: conversation.id,
        householdId: actor.householdId,
        question,
        modality,
        answerText,
        answerKind: route === 'SAFETY' ? 'REFUSED' : 'ESCALATE',
        citations: [],
        kbVersion: 'none',
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-policy.v1',
      });
      return this.response(
        saved,
        conversation.id,
        answerText,
        route === 'SAFETY' ? 'REFUSED' : 'ESCALATE',
        [],
        {
          modelVersion: 'policy.v1',
          promptVersion: 'advisory-policy.v1',
          kbVersion: 'none',
        },
      );
    }

    let speciesId = input.speciesId;
    if (!speciesId) {
      const mentioned = await this.catalog.resolveSpeciesText(question);
      if (mentioned.length === 1 && !mentioned[0]?.isGeneric) {
        speciesId = mentioned[0]?.speciesId;
      }
    }
    const retrieved = await this.search.search({
      question,
      speciesId,
      regionCode: household.provinceCode,
    });

    if (retrieved.chunks.length === 0) {
      await this.knowledge.recordNoAnswer({
        question,
        normalizedQuestion: question,
        context: {
          householdId: actor.householdId,
          speciesId: input.speciesId,
          provinceCode: household.provinceCode,
        },
      });
      const saved = await this.repo.appendExchange({
        conversationId: conversation.id,
        householdId: actor.householdId,
        question,
        modality,
        answerText: FALLBACK_ANSWER,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: retrieved.kbVersion,
        modelVersion: 'policy.v1',
        promptVersion: 'advisory-fallback.v1',
      });
      return this.response(
        saved,
        conversation.id,
        FALLBACK_ANSWER,
        'FALLBACK',
        [],
        {
          modelVersion: 'policy.v1',
          promptVersion: 'advisory-fallback.v1',
          kbVersion: retrieved.kbVersion,
        },
      );
    }

    const llmAnswer = await this.llm.generateAnswer(
      {
        question,
        knowledge: retrieved.chunks.map((item) => ({
          id: item.knowledgeItemId,
          version: item.version,
          title: item.title,
          summary: item.summary,
          excerpt: item.excerpt,
          kind: item.kind,
          chunkId: item.chunkId,
        })),
        location: {
          provinceCode: household.provinceCode,
          communeCode: household.communeCode,
        },
      },
      {
        householdId: actor.householdId,
        conversationId: conversation.id,
      },
    );
    const validated = validateGroundedAnswer({
      llmAnswer,
      retrieved: retrieved.chunks.map((item) => ({
        id: item.knowledgeItemId,
        version: item.version,
        title: item.title,
        summary: item.summary,
        excerpt: item.excerpt,
        kind: item.kind,
        chunkId: item.chunkId,
      })),
    });

    if (!validated) {
      await this.knowledge.recordNoAnswer({
        question,
        normalizedQuestion: question,
        context: {
          householdId: actor.householdId,
          reason: 'INVALID_CITATIONS',
        },
      });
      const saved = await this.repo.appendExchange({
        conversationId: conversation.id,
        householdId: actor.householdId,
        question,
        modality,
        answerText: FALLBACK_ANSWER,
        answerKind: 'FALLBACK',
        citations: [],
        kbVersion: retrieved.kbVersion,
        modelVersion: llmAnswer.modelVersion,
        promptVersion: llmAnswer.promptVersion,
      });
      return this.response(
        saved,
        conversation.id,
        FALLBACK_ANSWER,
        'FALLBACK',
        [],
        {
          modelVersion: llmAnswer.modelVersion,
          promptVersion: llmAnswer.promptVersion,
          kbVersion: retrieved.kbVersion,
        },
      );
    }

    const answerText = [
      validated.conclusion,
      ...validated.steps.map((step) => `• ${step}`),
    ].join('\n');
    const saved = await this.repo.appendExchange({
      conversationId: conversation.id,
      householdId: actor.householdId,
      question,
      modality,
      answerText,
      answerKind: 'GROUNDED',
      citations: validated.citations,
      kbVersion: retrieved.kbVersion,
      modelVersion: llmAnswer.modelVersion,
      promptVersion: llmAnswer.promptVersion,
    });
    return this.response(
      saved,
      conversation.id,
      answerText,
      'GROUNDED',
      validated.citations,
      {
        modelVersion: llmAnswer.modelVersion,
        promptVersion: llmAnswer.promptVersion,
        kbVersion: retrieved.kbVersion,
      },
    );
  }

  async feedback(
    actor: { householdId: string },
    answerId: string,
    input: {
      rating: FeedbackRating;
      reasonCode?: string;
      note?: string;
    },
  ) {
    const log = await this.repo.findAnswerLogById(answerId);
    if (!log || log.householdId !== actor.householdId) {
      throw notFound('ANSWER_NOT_FOUND', 'Không tìm thấy câu trả lời.');
    }
    return this.repo.upsertFeedback({
      answerId,
      householdId: actor.householdId,
      rating: input.rating,
      reasonCode: input.reasonCode,
      note: input.note?.trim() || undefined,
    });
  }

  listConversations(householdId: string) {
    return this.repo.listConversations(householdId);
  }

  async getConversation(householdId: string, id: string) {
    const conversation = await this.repo.findConversationById(id);
    if (!conversation || conversation.householdId !== householdId) {
      throw notFound(
        'CONVERSATION_NOT_FOUND',
        'Không tìm thấy cuộc trò chuyện.',
      );
    }
    const messages = await this.repo.listMessages(id);
    return { conversation, messages };
  }

  async closeConversation(householdId: string, id: string) {
    const conversation = await this.repo.findConversationById(id);
    if (!conversation || conversation.householdId !== householdId) {
      throw notFound(
        'CONVERSATION_NOT_FOUND',
        'Không tìm thấy cuộc trò chuyện.',
      );
    }
    if (conversation.status === 'CLOSED') return conversation;
    return this.repo.closeConversation(id);
  }

  private response(
    saved: { answerLog: { id: string } },
    conversationId: string,
    answerText: string,
    answerKind: string,
    citations: unknown[],
    meta: { modelVersion: string; promptVersion: string; kbVersion: string },
  ) {
    return {
      conversationId,
      answerId: saved.answerLog.id,
      answer: {
        text: answerText,
        answerKind,
        citations,
        ...meta,
      },
    };
  }
}
