import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { DiagnosisService } from '../application/diagnosis.service.js';
import {
  CreateDiagnosisCaseDto,
  DiagnosisFeedbackDto,
} from './diagnosis.dto.js';

@ApiBearerAuth()
@ApiTags('diagnosis')
@Controller('diagnosis')
export class DiagnosisController {
  constructor(private readonly diagnosis: DiagnosisService) {}

  @Post('cases')
  create(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateDiagnosisCaseDto,
  ) {
    return this.diagnosis.createCase(actor, body);
  }

  @Get('cases')
  list(@CurrentAccount() actor: AuthenticatedActor) {
    return this.diagnosis.listCases(actor.householdId);
  }

  @Get('cases/:id')
  get(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.diagnosis.getCase(actor.householdId, id);
  }

  @Post('cases/:id/feedback')
  feedback(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DiagnosisFeedbackDto,
  ) {
    return this.diagnosis.feedback(actor.householdId, id, body);
  }
}
