import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { DiagnosisService } from '../application/diagnosis.service.js';
import {
  CreateDiagnosisCaseDto,
  DiagnosisCaseResponseDto,
  DiagnosisFeedbackDto,
  DiagnosisFeedbackResponseDto,
  SelectDiagnosisCandidateDto,
} from './diagnosis.dto.js';

@ApiBearerAuth()
@ApiTags('diagnosis')
@Controller('diagnosis')
export class DiagnosisController {
  constructor(private readonly diagnosis: DiagnosisService) {}

  @Post('cases')
  @ApiOperation({
    summary:
      'Create a diagnosis case linked to household farm unit/site and optional origin conversation; supports idempotency.',
  })
  @ApiCreatedResponse({ type: DiagnosisCaseResponseDto })
  create(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateDiagnosisCaseDto,
  ) {
    return this.diagnosis.createCase(actor, body);
  }

  @Get('cases')
  @ApiOkResponse({ type: [DiagnosisCaseResponseDto] })
  list(@CurrentAccount() actor: AuthenticatedActor) {
    return this.diagnosis.listCases(actor.householdId);
  }

  @Get('cases/:id')
  @ApiOkResponse({ type: DiagnosisCaseResponseDto })
  get(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.diagnosis.getCase(actor.householdId, id);
  }

  @Patch('cases/:id/selected-candidate')
  @ApiOperation({
    summary:
      'Persist the diagnosis candidate selected by the household member.',
  })
  @ApiOkResponse({ type: DiagnosisCaseResponseDto })
  selectCandidate(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SelectDiagnosisCandidateDto,
  ) {
    return this.diagnosis.selectCandidate(
      actor.householdId,
      id,
      body.selectedCandidateId,
    );
  }

  @Post('cases/:id/feedback')
  @ApiOperation({
    summary:
      'Submit/update the single current feedback per (case, household) without duplicating rows.',
  })
  @ApiCreatedResponse({ type: DiagnosisFeedbackResponseDto })
  feedback(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DiagnosisFeedbackDto,
  ) {
    return this.diagnosis.feedback(actor.householdId, id, body);
  }
}
