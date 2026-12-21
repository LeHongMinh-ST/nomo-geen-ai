import { Inject, Injectable } from '@nestjs/common';
import type { UnansweredStatus } from '@prisma/client';
import { badRequest, notFound } from '../../../shared/errors/domain-error.js';
import { redactPii } from '../../../shared/safety/redact.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../../knowledge/domain/knowledge.repository.js';

@Injectable()
export class UnansweredQuestionService {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
  ) {}

  async record(input: {
    question: string;
    normalizedQuestion: string;
    context: Record<string, unknown>;
    redactNames?: Array<string | null | undefined>;
  }) {
    const options = { names: input.redactNames };
    const question = redactPii(input.question, options);
    const normalized = normalizeText(
      redactPii(input.normalizedQuestion, options),
    );
    const existing = await this.repo.findUnansweredByNormalized(normalized);
    if (existing) return this.repo.incrementUnanswered(existing.id);
    return this.repo.createUnanswered({
      question,
      normalizedQuestion: normalized,
      context: input.context,
    });
  }

  list(status?: UnansweredStatus) {
    return this.repo.listUnanswered(status);
  }

  async triage(
    id: string,
    input: { status?: UnansweredStatus; assignedTo?: string | null },
  ) {
    const existing = await this.repo.findUnansweredById(id);
    if (!existing) {
      throw notFound(
        'UNANSWERED_NOT_FOUND',
        'Không tìm thấy câu hỏi chưa có dữ liệu.',
      );
    }
    if (
      input.status &&
      !['OPEN', 'TRIAGED', 'RESOLVED'].includes(input.status)
    ) {
      throw badRequest('INVALID_STATUS', 'Trạng thái không hợp lệ.');
    }
    return this.repo.updateUnanswered(id, input);
  }
}
