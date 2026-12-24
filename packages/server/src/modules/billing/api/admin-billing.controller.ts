import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AdminOnly,
  CurrentAdmin,
} from '../../../shared/auth/admin-auth.guard.js';
import type { AuthenticatedAdmin } from '../../../shared/auth/admin-auth.types.js';
import { AdminBillingQueryService } from '../application/admin-household.query.js';
import { PlanService } from '../application/plan.service.js';
import { SubscriptionService } from '../application/subscription.service.js';
import {
  ApproveSubscriptionDto,
  AssignSubscriptionDto,
  CreatePlanDto,
  DecisionNoteDto,
  ListHouseholdsQueryDto,
  ListSubscriptionsQueryDto,
  UpdatePlanDto,
} from './admin-billing.dto.js';

@AdminOnly()
@ApiBearerAuth()
@ApiTags('admin-billing')
@Controller('admin')
export class AdminBillingController {
  constructor(
    private readonly plans: PlanService,
    private readonly subscriptions: SubscriptionService,
    private readonly queries: AdminBillingQueryService,
  ) {}

  @Get('plans')
  listPlans() {
    return this.plans.listWithHouseholdCounts();
  }

  @Post('plans')
  createPlan(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() body: CreatePlanDto,
  ) {
    return this.plans.create(admin.adminId, body);
  }

  @Patch('plans/:id')
  updatePlan(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdatePlanDto,
  ) {
    return this.plans.update(admin.adminId, id, body);
  }

  @Get('subscriptions')
  listSubscriptions(@Query() query: ListSubscriptionsQueryDto) {
    return this.queries.listSubscriptions(query);
  }

  @Post('subscriptions/:id/approve')
  approve(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ApproveSubscriptionDto,
  ) {
    return this.subscriptions.approve(id, admin.adminId, body);
  }

  @Post('subscriptions/:id/reject')
  reject(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecisionNoteDto,
  ) {
    return this.subscriptions.reject(id, admin.adminId, body);
  }

  @Post('subscriptions/:id/cancel')
  cancel(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecisionNoteDto,
  ) {
    return this.subscriptions.cancel(id, admin.adminId, body);
  }

  @Get('households')
  listHouseholds(@Query() query: ListHouseholdsQueryDto) {
    return this.queries.listHouseholds(query);
  }

  @Get('households/:id')
  getHousehold(@Param('id', ParseUUIDPipe) id: string) {
    return this.queries.getHousehold(id);
  }

  @Post('households/:id/subscriptions')
  assign(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AssignSubscriptionDto,
  ) {
    return this.subscriptions.assign(id, admin.adminId, body);
  }
}
