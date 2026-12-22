import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { CaptureService } from '../application/capture.service.js';
import {
  ConfirmCaptureDto,
  CorrectDraftFieldDto,
  CreateCaptureSessionDto,
  RecordCareTaskApplicationDto,
  RecordHarvestDto,
  SubmitCaptureTurnDto,
} from './capture.dto.js';

@ApiBearerAuth()
@ApiTags('capture')
@Controller('capture')
export class CaptureController {
  constructor(private readonly capture: CaptureService) {}

  @Post('sessions')
  createSession(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateCaptureSessionDto,
  ) {
    return this.capture.createSession(actor, body);
  }

  @Get('sessions/:id')
  getSession(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.capture.getSession(actor, id);
  }

  @Post('sessions/:id/turns')
  submitTurn(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SubmitCaptureTurnDto,
  ) {
    return this.capture.submitTurn(actor, id, body);
  }

  @Post('sessions/:id/correct-field')
  correctField(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CorrectDraftFieldDto,
  ) {
    return this.capture.correctField(actor, id, body);
  }

  @Post('sessions/:id/confirm')
  confirm(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConfirmCaptureDto,
  ) {
    return this.capture.confirm(actor, id, body);
  }

  @HttpCode(200)
  @Post('sessions/:id/cancel')
  cancel(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.capture.cancel(actor, id);
  }

  @Post('harvests')
  recordHarvest(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: RecordHarvestDto,
  ) {
    return this.capture.recordHarvest(actor, { ...body });
  }

  @Post('care-tasks/:taskId/application')
  recordCareTaskApplication(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() body: RecordCareTaskApplicationDto,
  ) {
    return this.capture.recordCareTaskApplication(actor, taskId, body);
  }
}
