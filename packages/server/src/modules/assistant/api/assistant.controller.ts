import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { AssistantService } from '../application/assistant.service.js';
import {
  AssistantMessageResponseDto,
  SendAssistantMessageDto,
} from './assistant.dto.js';

@ApiBearerAuth()
@ApiTags('assistant')
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @HttpCode(200)
  @Post('messages')
  @ApiOperation({
    summary:
      'Unified Assistant turn: classify intent, build bounded household context, route to advisory/capture/safety.',
  })
  @ApiOkResponse({ type: AssistantMessageResponseDto })
  send(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: SendAssistantMessageDto,
  ) {
    return this.assistant.sendMessage(actor, body);
  }
}
