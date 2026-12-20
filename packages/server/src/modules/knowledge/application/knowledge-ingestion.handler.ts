import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { OutboxHandlers } from '../../../shared/outbox/outbox-handlers.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../domain/knowledge.events.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import { KnowledgeIngestionService } from './knowledge-ingestion.service.js';

@Injectable()
export class KnowledgeIngestionHandler implements OnModuleInit {
  constructor(
    private readonly handlers: OutboxHandlers,
    private readonly ingestion: KnowledgeIngestionService,
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
  ) {}

  onModuleInit(): void {
    this.handlers.register(KNOWLEDGE_INGESTION_EVENT, (event) =>
      this.handle(event.payload),
    );
  }

  private async handle(payload: Record<string, unknown>): Promise<void> {
    const itemId =
      typeof payload.knowledgeItemId === 'string'
        ? payload.knowledgeItemId
        : undefined;
    if (!itemId) return;
    const item = await this.repo.findItemById(itemId);
    if (item?.status !== 'APPROVED') return;
    await this.ingestion.ingestApprovedItemStrict(item);
  }
}
