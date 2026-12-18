import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { SafetyDecisionService } from '../application/safety-decision.service.js';
import {
  EvaluateSafetyCheckDto,
  SafetyStatusQueryDto,
  SafetyWindowsQueryDto,
} from './safety.dto.js';

@ApiBearerAuth()
@ApiTags('safety')
@Controller('safety')
export class SafetyController {
  constructor(private readonly safety: SafetyDecisionService) {}

  @Post('checks')
  evaluate(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: EvaluateSafetyCheckDto,
  ) {
    return this.safety.evaluateCheck(actor, body);
  }

  @Get('status')
  status(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query() query: SafetyStatusQueryDto,
  ) {
    return this.safety.getStatus(actor, query);
  }

  @Get('windows')
  windows(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query() query: SafetyWindowsQueryDto,
  ) {
    return this.safety.listWindows(actor, query);
  }
}
