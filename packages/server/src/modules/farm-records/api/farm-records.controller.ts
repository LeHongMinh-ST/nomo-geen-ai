import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { FarmRecordsService } from '../application/farm-records.service.js';
import { CorrectEventDto, CreateFarmDto } from './farm-records.dto.js';

@ApiBearerAuth()
@ApiTags('farm-records')
@Controller('farm-records')
export class FarmRecordsController {
  constructor(private readonly records: FarmRecordsService) {}

  @Get('farms')
  farms(@CurrentAccount() actor: AuthenticatedActor) {
    return this.records.listFarms(actor.householdId);
  }

  @Post('farms')
  createFarm(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateFarmDto,
  ) {
    return this.records.createFarm(actor.householdId, body);
  }

  @Get('sites')
  sites(@CurrentAccount() actor: AuthenticatedActor) {
    return this.records.listSites(actor.householdId);
  }

  @Get('units')
  units(@CurrentAccount() actor: AuthenticatedActor) {
    return this.records.listUnits(actor.householdId);
  }

  @Get('events')
  events(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query('unitId') unitId?: string,
    @Query('siteId') siteId?: string,
  ) {
    return this.records.listEvents(actor.householdId, { unitId, siteId });
  }

  @Post('events/:id/correct')
  correctEvent(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CorrectEventDto,
  ) {
    return this.records.correctEvent(actor.householdId, actor.accountId, id, {
      ...(body.note ? { note: body.note } : {}),
      correctedAt: new Date().toISOString(),
    });
  }
}
