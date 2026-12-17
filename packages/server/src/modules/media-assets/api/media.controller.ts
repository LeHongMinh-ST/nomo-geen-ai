import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount, Public } from '../../../shared/auth/decorators.js';
import { badRequest } from '../../../shared/errors/domain-error.js';
import { MediaService } from '../application/media.service.js';
import { UploadMediaQueryDto } from './media.dto.js';

interface MultipartFileLike {
  mimetype: string;
  filename: string;
  toBuffer(): Promise<Buffer>;
}

interface MultipartRequestLike {
  file(): Promise<MultipartFileLike | undefined>;
}

@ApiBearerAuth()
@ApiTags('media-assets')
@Controller('media-assets')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @ApiConsumes('multipart/form-data')
  @Post()
  async upload(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query() query: UploadMediaQueryDto,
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
    return this.media.upload(actor.householdId, query.purpose, {
      data,
      mime: part.mimetype,
      originalName: part.filename,
    });
  }

  @Get(':id')
  get(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.media.getAsset(actor.householdId, id);
  }

  @Get(':id/signed-url')
  signedUrl(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.media.getSignedUrl(actor.householdId, id);
  }

  @Public()
  @Get(':id/content')
  async content(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('expires') expires: string,
    @Query('token') token: string,
  ): Promise<StreamableFile> {
    const file = await this.media.readSignedContent(id, expires, token);
    return new StreamableFile(file.data, { type: file.mime });
  }
}
