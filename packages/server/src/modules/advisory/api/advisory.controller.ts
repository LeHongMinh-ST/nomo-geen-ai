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
import { AdvisoryService } from '../application/advisory.service.js';
import { AnswerFeedbackDto, AskQuestionDto } from './advisory.dto.js';

@ApiBearerAuth()
@ApiTags('advisory')
@Controller('advisory')
export class AdvisoryController {
  constructor(private readonly advisory: AdvisoryService) {}

  @Post('questions')
  ask(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: AskQuestionDto,
  ) {
    return this.advisory.ask(actor, body);
  }

  @Post('answers/:answerId/feedback')
  feedback(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('answerId', ParseUUIDPipe) answerId: string,
    @Body() body: AnswerFeedbackDto,
  ) {
    return this.advisory.feedback(actor, answerId, body);
  }

  @Get('conversations')
  list(@CurrentAccount() actor: AuthenticatedActor) {
    return this.advisory.listConversations(actor.householdId);
  }

  @Post('conversations')
  create(@CurrentAccount() actor: AuthenticatedActor) {
    return this.advisory.createConversation(actor.householdId);
  }

  @Get('conversations/:id')
  get(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.advisory.getConversation(actor.householdId, id);
  }

  @HttpCode(200)
  @Post('conversations/:id/close')
  close(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.advisory.closeConversation(actor.householdId, id);
  }
}
