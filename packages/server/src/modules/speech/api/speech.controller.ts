import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import {
  type MultipartRequestLike,
  readMultipartUpload,
} from '../../../shared/http/multipart.js';
import { SpeechService } from '../application/speech.service.js';
import { SynthesizeSpeechDto, TranscribeSpeechDto } from './speech.dto.js';

@ApiBearerAuth()
@ApiTags('speech')
@Controller('speech')
export class SpeechController {
  constructor(private readonly speech: SpeechService) {}

  @Get('asr/status')
  asrStatus() {
    return this.speech.getAsrStatus();
  }

  @Get('tts/status')
  ttsStatus() {
    return this.speech.getTtsStatus();
  }

  @HttpCode(200)
  @Post('asr')
  transcribe(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: TranscribeSpeechDto,
  ) {
    return this.speech.transcribeMedia(actor, body.mediaAssetId);
  }

  @ApiConsumes('multipart/form-data')
  @Post('asr/upload')
  async transcribeUpload(
    @CurrentAccount() actor: AuthenticatedActor,
    @Req() request: MultipartRequestLike,
  ) {
    const file = await readMultipartUpload(request);
    return this.speech.transcribeUpload(actor, file);
  }

  @HttpCode(200)
  @Post('tts')
  synthesize(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: SynthesizeSpeechDto,
  ) {
    return this.speech.synthesize(actor, body);
  }
}
