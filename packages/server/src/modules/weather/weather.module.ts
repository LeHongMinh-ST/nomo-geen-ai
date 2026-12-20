import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { WeatherController } from './api/weather.controller.js';
import { WeatherService } from './application/weather.service.js';
import { WeatherRefreshScheduler } from './application/weather-refresh.scheduler.js';
import { WEATHER_REPOSITORY } from './domain/weather.repository.js';
import { WEATHER_PROVIDER } from './domain/weather-provider.port.js';
import { PrismaWeatherRepository } from './infrastructure/prisma-weather.repository.js';
import { createWeatherProvider } from './infrastructure/weather-provider.factory.js';

@Module({
  imports: [AccessHouseholdModule, KnowledgeModule],
  controllers: [WeatherController],
  providers: [
    WeatherService,
    WeatherRefreshScheduler,
    {
      provide: WEATHER_REPOSITORY,
      useClass: PrismaWeatherRepository,
    },
    {
      provide: WEATHER_PROVIDER,
      inject: [ConfigService],
      useFactory: createWeatherProvider,
    },
  ],
  exports: [WeatherService],
})
export class WeatherModule {}
