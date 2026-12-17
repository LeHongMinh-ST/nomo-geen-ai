import { Module } from '@nestjs/common';
import { AccessHouseholdModule } from '../access-household/access-household.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { WeatherController } from './api/weather.controller.js';
import { WeatherService } from './application/weather.service.js';
import { WEATHER_REPOSITORY } from './domain/weather.repository.js';
import {
  OpenMeteoWeatherProvider,
  WEATHER_PROVIDER,
} from './infrastructure/open-meteo.provider.js';
import { PrismaWeatherRepository } from './infrastructure/prisma-weather.repository.js';

@Module({
  imports: [AccessHouseholdModule, KnowledgeModule],
  controllers: [WeatherController],
  providers: [
    WeatherService,
    {
      provide: WEATHER_REPOSITORY,
      useClass: PrismaWeatherRepository,
    },
    {
      provide: WEATHER_PROVIDER,
      useClass: OpenMeteoWeatherProvider,
    },
  ],
  exports: [WeatherService],
})
export class WeatherModule {}
