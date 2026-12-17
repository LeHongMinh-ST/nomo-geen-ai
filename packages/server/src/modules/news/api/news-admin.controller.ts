import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount, Roles } from '../../../shared/auth/decorators.js';
import { NewsService } from '../application/news.service.js';
import {
  CreateNewsArticleDto,
  ScheduleNewsDto,
  UpdateNewsArticleDto,
} from './news.dto.js';

@ApiBearerAuth()
@Roles('EDITOR', 'ADMIN')
@ApiTags('news-admin')
@Controller('news/admin')
export class NewsAdminController {
  constructor(private readonly news: NewsService) {}

  @Get('articles')
  list() {
    return this.news.listAll();
  }

  @Post('articles')
  create(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateNewsArticleDto,
  ) {
    return this.news.createDraft(actor.accountId, body);
  }

  @Post('articles/import')
  importDraft(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateNewsArticleDto,
  ) {
    return this.news.importExternalDraft(actor.accountId, body);
  }

  @Patch('articles/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateNewsArticleDto,
  ) {
    return this.news.update(id, body);
  }

  @Post('articles/:id/publish')
  publish(@Param('id', ParseUUIDPipe) id: string) {
    return this.news.publish(id);
  }

  @Post('articles/:id/schedule')
  schedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ScheduleNewsDto,
  ) {
    return this.news.schedule(id, body.publishedAt);
  }

  @Post('articles/:id/archive')
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.news.archive(id);
  }
}
