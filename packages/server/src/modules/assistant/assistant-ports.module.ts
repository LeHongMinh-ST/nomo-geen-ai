import { Module } from '@nestjs/common';
import { CARE_PLANNING_PORT } from './domain/care-planning.port.js';
import { SAFETY_DECISION_PORT } from './domain/safety-decision.port.js';
import { PrismaSafetyDecisionAdapter } from './infrastructure/prisma-safety-decision.adapter.js';
import { UnavailableCarePlanningAdapter } from './infrastructure/unavailable-care-planning.adapter.js';

@Module({
  providers: [
    { provide: SAFETY_DECISION_PORT, useClass: PrismaSafetyDecisionAdapter },
    { provide: CARE_PLANNING_PORT, useClass: UnavailableCarePlanningAdapter },
  ],
  exports: [SAFETY_DECISION_PORT, CARE_PLANNING_PORT],
})
export class AssistantPortsModule {}
