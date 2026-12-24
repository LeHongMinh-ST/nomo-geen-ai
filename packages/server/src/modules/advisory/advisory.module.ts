import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../../platform/ai-gateway/ai-gateway.module.js';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { SafetyDecisionModule } from '../safety-decision/safety-decision.module.js';
import { WeatherModule } from '../weather/weather.module.js';
import { AdvisoryController } from './api/advisory.controller.js';
import { AdvisoryService } from './application/advisory.service.js';
import { ADVISORY_REPOSITORY } from './domain/advisory.repository.js';
import { PrismaAdvisoryRepository } from './infrastructure/prisma-advisory.repository.js';

@Module({
  imports: [
    AccessHouseholdModule,
    KnowledgeModule,
    AiGatewayModule,
    BillingModule,
    SafetyDecisionModule,
    WeatherModule,
  ],
  controllers: [AdvisoryController],
  providers: [
    AdvisoryService,
    {
      provide: ADVISORY_REPOSITORY,
      useClass: PrismaAdvisoryRepository,
    },
  ],
  exports: [AdvisoryService, ADVISORY_REPOSITORY],
})
export class AdvisoryModule {}
