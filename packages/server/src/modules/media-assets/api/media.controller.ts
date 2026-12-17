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
import {
  type MultipartRequestLike,
  readMultipartUpload,
} from '../../../shared/http/multipart.js';
import { MediaService } from '../application/media.service.js';
import { UploadMediaQueryDto } from './media.dto.js';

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
    const file = await readMultipartUpload(request);
    return this.media.upload(actor.householdId, query.purpose, file);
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
