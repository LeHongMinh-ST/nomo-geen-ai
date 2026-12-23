import {
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  Post,
  StreamableFile,
} from '@nestjs/common';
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
import { streamReply } from './assistant-stream.js';

@ApiBearerAuth()
@ApiTags('assistant')
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  /** `Accept: text/event-stream` gets the answer while it is being written. */
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, no-transform')
  @Header('X-Accel-Buffering', 'no')
  @Post('messages')
  @ApiOperation({
    summary:
      'Unified Assistant turn: classify intent, build bounded household context, route to advisory/capture/safety.',
  })
  @ApiOkResponse({ type: AssistantMessageResponseDto })
  send(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: SendAssistantMessageDto,
    @Headers('accept') accept?: string,
  ) {
    if (!accept?.includes('text/event-stream')) {
      return this.assistant.sendMessage(actor, body);
    }
    return new StreamableFile(
      streamReply(
        (onPartial) => this.assistant.sendMessage(actor, body, onPartial),
        '/assistant/messages',
      ),
      { type: 'text/event-stream; charset=utf-8' },
    );
  }
}
