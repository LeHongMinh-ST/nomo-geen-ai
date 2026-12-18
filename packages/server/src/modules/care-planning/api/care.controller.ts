import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { CarePlanningService } from '../application/care-planning.service.js';
import {
  CareWeatherSuggestionsResponseDto,
  CompleteCareTaskDto,
  RescheduleCareTaskDto,
  SkipCareTaskDto,
} from './care.dto.js';

@ApiBearerAuth()
@ApiTags('care')
@Controller('care')
export class CareController {
  constructor(private readonly care: CarePlanningService) {}

  @Get('today')
  today(@CurrentAccount() actor: AuthenticatedActor) {
    return this.care.today(actor.householdId);
  }

  @Get('suggestions')
  @ApiOkResponse({ type: CareWeatherSuggestionsResponseDto })
  suggestions(@CurrentAccount() actor: AuthenticatedActor) {
    return this.care.weatherSuggestions(actor.householdId);
  }

  @Get('plans')
  listPlans(@CurrentAccount() actor: AuthenticatedActor) {
    return this.care.listPlans(actor.householdId);
  }

  @Get('plans/:id')
  getPlan(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.care.getPlan(actor.householdId, id);
  }

  @HttpCode(200)
  @Post('tasks/:id/complete')
  completeTask(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CompleteCareTaskDto,
  ) {
    return this.care.completeTask(actor.householdId, actor.accountId, id, body);
  }

  @HttpCode(200)
  @Post('tasks/:id/skip')
  skipTask(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SkipCareTaskDto,
  ) {
    return this.care.skipTask(actor.householdId, id, body);
  }

  @HttpCode(200)
  @Post('tasks/:id/reschedule')
  rescheduleTask(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RescheduleCareTaskDto,
  ) {
    return this.care.rescheduleTask(actor.householdId, id, body);
  }
}
