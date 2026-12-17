import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../../shared/auth/decorators.js';
import { NewsService } from '../application/news.service.js';
import { ListNewsQueryDto } from './news.dto.js';

@Public()
@ApiTags('news')
@Controller('news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  list(@Query() query: ListNewsQueryDto) {
    return this.news.listPublic(query);
  }

  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.news.getPublic(slug);
  }
}
