import { Body, Controller, Get, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { QuotaService } from '../application/quota.service.js';
import { SubscriptionService } from '../application/subscription.service.js';
import { transferContentOf } from '../domain/transfer-content.js';
import { CreateBillingRequestDto } from './billing.dto.js';

@ApiBearerAuth()
@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(
    private readonly quota: QuotaService,
    private readonly subscriptions: SubscriptionService,
    private readonly config: ConfigService,
  ) {}

  @Get('me')
  async me(@CurrentAccount() actor: AuthenticatedActor) {
    const [snapshot, pending, lastDecision] = await Promise.all([
      this.quota.snapshot(actor.householdId),
      this.subscriptions.pendingFor(actor.householdId),
      this.subscriptions.lastDecisionFor(actor.householdId),
    ]);
    return {
      ...snapshot,
      enforced: this.config.get<boolean>('QUOTA_ENFORCED') === true,
      pending,
      lastDecision,
    };
  }

  @Get('plans')
  async plans(@CurrentAccount() actor: AuthenticatedActor) {
    const plans = await this.subscriptions.listPurchasablePlans();
    const snapshot = await this.quota.snapshot(actor.householdId);
    const items = await Promise.all(
      plans.map(async (plan) => ({
        id: plan.id,
        code: plan.code,
        name: plan.name,
        description: plan.description,
        monthlyPriceVnd: plan.monthlyPriceVnd,
        questionLimit: plan.questionLimit,
        scanLimit: plan.scanLimit,
        status: plan.status,
        preview: await this.subscriptions.startPreview(
          actor.householdId,
          plan,
          { snapshot },
        ),
      })),
    );
    return { plans: items, payment: this.payment(actor.householdId) };
  }

  @Post('requests')
  request(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateBillingRequestDto,
  ) {
    return this.subscriptions.request(actor.householdId, body);
  }

  private payment(householdId: string) {
    const bankName = this.config.get<string>('BILLING_BANK_NAME');
    const accountNumber = this.config.get<string>(
      'BILLING_BANK_ACCOUNT_NUMBER',
    );
    const accountHolder = this.config.get<string>(
      'BILLING_BANK_ACCOUNT_HOLDER',
    );
    if (!bankName || !accountNumber || !accountHolder) return null;
    return {
      bankName,
      accountNumber,
      accountHolder,
      transferContent: transferContentOf(householdId),
    };
  }
}
