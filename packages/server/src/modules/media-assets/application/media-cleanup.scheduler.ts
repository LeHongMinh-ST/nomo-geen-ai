import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MediaService } from './media.service.js';

@Injectable()
export class MediaCleanupScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(MediaCleanupScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly media: MediaService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get<boolean>('MEDIA_CLEANUP_ENABLED')) return;
    const pollMs =
      (this.config.get<number>('MEDIA_CLEANUP_POLL_SECONDS') ?? 300) * 1000;
    this.timer = setInterval(() => {
      void this.tick();
    }, pollMs);
    this.timer.unref?.();
    void this.tick();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer ?? undefined);
    this.timer = null;
  }

  async tick(): Promise<{ expired: number; mediaIds: string[] }> {
    if (this.running) return { expired: 0, mediaIds: [] };
    this.running = true;
    try {
      const result = await this.media.cleanupExpired();
      if (result.expired > 0) {
        this.logger.log(`Expired ${result.expired} media asset(s) past TTL.`);
      }
      return result;
    } catch (error) {
      this.logger.warn(
        `Media cleanup round failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { expired: 0, mediaIds: [] };
    } finally {
      this.running = false;
    }
  }
}
