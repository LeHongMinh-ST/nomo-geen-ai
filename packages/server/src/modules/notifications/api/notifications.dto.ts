import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import {
  NOTIFICATION_TABS,
  type NotificationTab,
} from '../domain/notification.js';

export class NotificationScopeQueryDto {
  @ApiPropertyOptional({ enum: NOTIFICATION_TABS, default: 'all' })
  @IsOptional()
  @IsIn(NOTIFICATION_TABS)
  tab?: NotificationTab;
}
