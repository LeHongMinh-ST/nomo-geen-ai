import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../../platform/ai-gateway/ai-gateway.module.js';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { AdvisoryModule } from '../advisory/advisory.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { CaptureModule } from '../capture/capture.module.js';
import { CarePlanningModule } from '../care-planning/care-planning.module.js';
import { DiagnosisModule } from '../diagnosis/diagnosis.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { SafetyDecisionModule } from '../safety-decision/safety-decision.module.js';
import { WeatherModule } from '../weather/weather.module.js';
import { AssistantController } from './api/assistant.controller.js';
import { AssistantService } from './application/assistant.service.js';
import { ContextBuilder } from './application/context-builder.service.js';
import { SessionContextService } from './application/session-context.service.js';
import { CARE_PLANNING_PORT } from './domain/care-planning.port.js';
import { CarePlanningAdapter } from './infrastructure/care-planning.adapter.js';

@Module({
  imports: [
    AccessHouseholdModule,
    AdvisoryModule,
    AiGatewayModule,
    BillingModule,
    CaptureModule,
    CarePlanningModule,
    DiagnosisModule,
    KnowledgeModule,
    SafetyDecisionModule,
    WeatherModule,
  ],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    ContextBuilder,
    SessionContextService,
    CarePlanningAdapter,
    { provide: CARE_PLANNING_PORT, useExisting: CarePlanningAdapter },
  ],
  exports: [AssistantService, ContextBuilder],
})
export class AssistantModule {}
