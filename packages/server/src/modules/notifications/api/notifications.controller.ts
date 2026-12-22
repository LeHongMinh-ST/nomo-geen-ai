import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount } from '../../../shared/auth/decorators.js';
import { NotificationsService } from '../application/notifications.service.js';
import { NotificationScopeQueryDto } from './notifications.dto.js';

@ApiBearerAuth()
@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentAccount() actor: AuthenticatedActor) {
    return this.notifications.list(actor.householdId);
  }

  @Patch(':id/read')
  markRead(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(actor.householdId, id);
  }

  @HttpCode(200)
  @Post('read-all')
  markAllRead(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query() query: NotificationScopeQueryDto,
  ) {
    return this.notifications.markAllRead(actor.householdId, query.tab);
  }

  @Delete()
  deleteAll(
    @CurrentAccount() actor: AuthenticatedActor,
    @Query() query: NotificationScopeQueryDto,
  ) {
    return this.notifications.deleteAll(actor.householdId, query.tab);
  }
}
