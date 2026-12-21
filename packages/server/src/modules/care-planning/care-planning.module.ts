import { Module } from '@nestjs/common';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { SafetyDecisionModule } from '../safety-decision/safety-decision.module.js';
import { CareController } from './api/care.controller.js';
import { CarePlanningService } from './application/care-planning.service.js';
import { CareReminderScheduler } from './application/care-reminder.scheduler.js';

@Module({
  imports: [AccessHouseholdModule, SafetyDecisionModule],
  controllers: [CareController],
  providers: [CarePlanningService, CareReminderScheduler],
  exports: [CarePlanningService],
})
export class CarePlanningModule {}
