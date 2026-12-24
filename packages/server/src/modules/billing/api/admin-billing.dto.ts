import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { PlanStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { SUBSCRIPTION_VIEWS } from '../application/admin-household.query.js';

const PLAN_STATUSES: PlanStatus[] = ['DRAFT', 'ACTIVE', 'RETIRED'];

export class CreatePlanDto {
  @ApiProperty()
  @IsString()
  @MaxLength(30)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  monthlyPriceVnd!: number;

  @ApiProperty({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  questionLimit?: number | null;

  @ApiProperty({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  scanLimit?: number | null;

  @ApiProperty({ enum: PLAN_STATUSES })
  @IsIn(PLAN_STATUSES)
  status!: PlanStatus;
}

export class UpdatePlanDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  monthlyPriceVnd?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  questionLimit?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  scanLimit?: number | null;

  @ApiPropertyOptional({ enum: PLAN_STATUSES })
  @IsOptional()
  @IsIn(PLAN_STATUSES)
  status?: PlanStatus;
}

export class ListSubscriptionsQueryDto {
  @ApiPropertyOptional({ enum: SUBSCRIPTION_VIEWS })
  @IsOptional()
  @IsIn(SUBSCRIPTION_VIEWS)
  view?: (typeof SUBSCRIPTION_VIEWS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  planId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class ApproveSubscriptionDto {
  @ApiProperty()
  @IsUUID()
  planId!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  months!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  priceVnd!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amountVnd!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class DecisionNoteDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  note!: string;
}

export class AssignSubscriptionDto {
  @ApiProperty()
  @IsUUID()
  planId!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  months!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amountVnd!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({
    description:
      'Ngày bắt đầu (YYYY-MM-DD); bỏ trống để tính theo quy tắc hiện tại.',
    example: '2026-12-24',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Ngày bắt đầu phải có dạng YYYY-MM-DD.',
  })
  startsOn?: string;

  @ApiPropertyOptional({
    enum: ['CUSTOM', 'EXTEND'],
    description:
      'CUSTOM tạo thuê bao mới; EXTEND cộng thêm tháng vào thuê bao đang dùng.',
  })
  @IsOptional()
  @IsIn(['CUSTOM', 'EXTEND'])
  mode?: 'CUSTOM' | 'EXTEND';
}

export class ListHouseholdsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
