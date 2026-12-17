import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WeatherService } from './weather.service.js';

@Injectable()
export class WeatherRefreshScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(WeatherRefreshScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly weather: WeatherService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get<boolean>('WEATHER_SCHEDULER_ENABLED')) return;
    const pollMs =
      (this.config.get<number>('WEATHER_SCHEDULER_POLL_SECONDS') ?? 60) * 1000;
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

  async tick() {
    if (this.running) {
      return { locations: 0, refreshed: 0, fresh: 0, failed: 0 };
    }
    this.running = true;
    try {
      return await this.weather.refreshActiveLocations();
    } catch (error) {
      this.logger.warn(
        `Weather refresh round failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { locations: 0, refreshed: 0, fresh: 0, failed: 1 };
    } finally {
      this.running = false;
    }
  }
}
