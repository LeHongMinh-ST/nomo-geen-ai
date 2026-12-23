import {
  Body,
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
import { PushNotificationService } from '../application/push-notification.service.js';
import {
  NotificationScopeQueryDto,
  PushSubscribeDto,
  PushUnsubscribeDto,
} from './notifications.dto.js';

@ApiBearerAuth()
@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly push: PushNotificationService,
  ) {}

  @Get('push/config')
  getPushConfig() {
    return this.push.getPublicConfig();
  }

  @HttpCode(200)
  @Post('push/subscribe')
  subscribePush(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() dto: PushSubscribeDto,
  ) {
    return this.push.subscribe({
      accountId: actor.accountId,
      householdId: actor.householdId,
      endpoint: dto.endpoint,
      keys: dto.keys,
      userAgent: dto.userAgent,
    });
  }

  @HttpCode(200)
  @Post('push/unsubscribe')
  unsubscribePush(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() dto: PushUnsubscribeDto,
  ) {
    return this.push.unsubscribe(actor.accountId, dto.endpoint);
  }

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
