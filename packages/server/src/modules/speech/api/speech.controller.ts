import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { badRequest } from '../../../shared/errors/domain-error.js';
import { SpeechService } from '../application/speech.service.js';
import { SynthesizeSpeechDto, TranscribeSpeechDto } from './speech.dto.js';

interface MultipartFileLike {
  mimetype: string;
  filename: string;
  toBuffer(): Promise<Buffer>;
}

interface MultipartRequestLike {
  file(): Promise<MultipartFileLike | undefined>;
}

@ApiBearerAuth()
@ApiTags('speech')
@Controller('speech')
export class SpeechController {
  constructor(private readonly speech: SpeechService) {}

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
    let part: MultipartFileLike | undefined;
    try {
      part = await request.file();
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'FST_REQ_FILE_TOO_LARGE'
      ) {
        throw badRequest('MEDIA_TOO_LARGE', 'Tệp vượt quá giới hạn cho phép.');
      }
      throw error;
    }
    if (!part) {
      throw badRequest('MEDIA_FILE_REQUIRED', 'Chưa chọn tệp để tải lên.');
    }
    const data = await part.toBuffer();
    return this.speech.transcribeUpload(actor, {
      data,
      mime: part.mimetype,
      originalName: part.filename,
    });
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
