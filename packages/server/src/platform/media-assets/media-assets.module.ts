import { Module } from '@nestjs/common';
import { MediaController } from './api/media.controller.js';
import { MediaService } from './application/media.service.js';
import { MediaCleanupScheduler } from './application/media-cleanup.scheduler.js';
import { MEDIA_REPOSITORY } from './domain/media.repository.js';
import { LocalMediaStorage } from './infrastructure/local-media.storage.js';
import { PrismaMediaRepository } from './infrastructure/prisma-media.repository.js';

@Module({
  controllers: [MediaController],
  providers: [
    MediaService,
    MediaCleanupScheduler,
    LocalMediaStorage,
    {
      provide: MEDIA_REPOSITORY,
      useClass: PrismaMediaRepository,
    },
  ],
  exports: [MediaService],
})
export class MediaAssetsModule {}
