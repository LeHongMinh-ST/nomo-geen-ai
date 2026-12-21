import { Inject, Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/clock/clock.js';
import { OutboxHandlers } from '../../../shared/outbox/outbox-handlers.js';
import { KNOWLEDGE_INGESTION_EVENT } from '../domain/knowledge.events.js';
import { isKnowledgeItemEffective } from '../domain/knowledge.js';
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
    @Optional() @Inject(CLOCK) private readonly clock?: Clock,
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
    if (!item) return;
    if (item.status !== 'APPROVED') {
      await this.ingestion.skipItem({
        knowledgeItemId: item.id,
        knowledgeVersion: item.version,
      });
      return;
    }
    if (!isKnowledgeItemEffective(item, this.clock?.now())) {
      await this.ingestion.skipItem({
        knowledgeItemId: item.id,
        knowledgeVersion: item.version,
      });
      return;
    }
    await this.ingestion.ingestApprovedItemStrict(item);
  }
}
