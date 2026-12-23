import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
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

export class PushSubscriptionKeysDto {
  @ApiProperty({ maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  p256dh!: string;

  @ApiProperty({ maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  auth!: string;
}

export class PushSubscribeDto {
  @ApiProperty({ maxLength: 1024 })
  @IsString()
  @MaxLength(1024)
  @Matches(/^https:\/\//, {
    message: 'endpoint phải là URL https của push service.',
  })
  endpoint!: string;

  @ApiProperty({ type: PushSubscriptionKeysDto })
  @ValidateNested()
  @Type(() => PushSubscriptionKeysDto)
  keys!: PushSubscriptionKeysDto;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  userAgent?: string;
}

export class PushUnsubscribeDto {
  @ApiProperty({ maxLength: 1024 })
  @IsString()
  @MaxLength(1024)
  @Matches(/^https:\/\//, {
    message: 'endpoint phải là URL https của push service.',
  })
  endpoint!: string;
}
