import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount, Roles } from '../../../shared/auth/decorators.js';
import { WeatherService } from '../application/weather.service.js';
import { CurrentWeatherQueryDto, IngestWeatherDto } from './weather.dto.js';

@ApiBearerAuth()
@ApiTags('weather')
@Controller('weather')
export class WeatherController {
  constructor(private readonly weather: WeatherService) {}

  @Get('current')
  current(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query() query: CurrentWeatherQueryDto,
  ) {
    return this.weather.getCurrent(actor.householdId, query);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('ingest')
  ingest(@Body() body: IngestWeatherDto) {
    return this.weather.ingest(body);
  }
}
