import { Module } from '@nestjs/common';
import { NewsController } from './api/news.controller.js';
import { NewsAdminController } from './api/news-admin.controller.js';
import { NewsService } from './application/news.service.js';
import { NEWS_REPOSITORY } from './domain/news.repository.js';
import { PrismaNewsRepository } from './infrastructure/prisma-news.repository.js';

@Module({
  controllers: [NewsController, NewsAdminController],
  providers: [
    NewsService,
    {
      provide: NEWS_REPOSITORY,
      useClass: PrismaNewsRepository,
    },
  ],
  exports: [NewsService],
})
export class NewsModule {}
