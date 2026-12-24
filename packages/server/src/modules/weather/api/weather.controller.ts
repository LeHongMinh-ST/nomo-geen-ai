import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AdminOnly } from '../../../shared/auth/admin-auth.guard.js';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { WeatherService } from '../application/weather.service.js';
import {
  CurrentWeatherQueryDto,
  IngestWeatherDto,
  WeatherCurrentResponseDto,
} from './weather.dto.js';

@ApiBearerAuth()
@ApiTags('weather')
@Controller('weather')
export class WeatherController {
  constructor(private readonly weather: WeatherService) {}

  @Get('current')
  @ApiOkResponse({ type: WeatherCurrentResponseDto })
  current(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query() query: CurrentWeatherQueryDto,
  ) {
    return this.weather.getCurrent(actor.householdId, query);
  }

  @AdminOnly('ADMIN', 'EDITOR')
  @Post('ingest')
  ingest(@Body() body: IngestWeatherDto) {
    return this.weather.ingest(body);
  }
}
