import { Module } from '@nestjs/common';
import { CarePlanningModule } from '../care-planning/care-planning.module.js';
import { CarePlanningAdapter } from '../care-planning/infrastructure/care-planning.adapter.js';
import { SafetyDecisionModule } from '../safety-decision/safety-decision.module.js';
import { CARE_PLANNING_PORT } from './domain/care-planning.port.js';
import { SAFETY_DECISION_PORT } from './domain/safety-decision.port.js';
import { PrismaSafetyDecisionAdapter } from './infrastructure/prisma-safety-decision.adapter.js';

@Module({
  imports: [CarePlanningModule, SafetyDecisionModule],
  providers: [
    { provide: SAFETY_DECISION_PORT, useClass: PrismaSafetyDecisionAdapter },
    { provide: CARE_PLANNING_PORT, useExisting: CarePlanningAdapter },
  ],
  exports: [SAFETY_DECISION_PORT, CARE_PLANNING_PORT],
})
export class AssistantPortsModule {}
