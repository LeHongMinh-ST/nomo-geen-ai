import { Module } from '@nestjs/common';
import { AdminBillingController } from './api/admin-billing.controller.js';
import { BillingController } from './api/billing.controller.js';
import { AdminBillingQueryService } from './application/admin-household.query.js';
import { PlanService } from './application/plan.service.js';
import { QuotaService } from './application/quota.service.js';
import { SubscriptionService } from './application/subscription.service.js';

@Module({
  controllers: [BillingController, AdminBillingController],
  providers: [
    QuotaService,
    SubscriptionService,
    PlanService,
    AdminBillingQueryService,
  ],
  exports: [QuotaService, SubscriptionService],
})
export class BillingModule {}
