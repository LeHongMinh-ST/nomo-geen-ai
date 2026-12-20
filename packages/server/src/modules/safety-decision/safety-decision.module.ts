import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { SafetyController } from './api/safety.controller.js';
import { SafetyDecisionService } from './application/safety-decision.service.js';
import { SAFETY_REPOSITORY } from './domain/safety.repository.js';
import { SAFETY_DECISION_PORT } from './domain/safety-decision.port.js';
import { PrismaSafetyRepository } from './infrastructure/prisma-safety.repository.js';
import { SafetyDecisionAdapter } from './infrastructure/safety-decision.adapter.js';

@Module({
  imports: [KnowledgeModule],
  controllers: [SafetyController],
  providers: [
    SafetyDecisionService,
    {
      provide: SAFETY_DECISION_PORT,
      useClass: SafetyDecisionAdapter,
    },
    {
      provide: SAFETY_REPOSITORY,
      useClass: PrismaSafetyRepository,
    },
  ],
  exports: [SafetyDecisionService, SAFETY_DECISION_PORT],
})
export class SafetyDecisionModule {}
