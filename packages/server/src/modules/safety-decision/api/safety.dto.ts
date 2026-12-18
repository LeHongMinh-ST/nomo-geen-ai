import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OutputType, SafetyCheckType } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class EvaluateSafetyCheckDto {
  @ApiProperty({ enum: SafetyCheckType })
  @IsEnum(SafetyCheckType)
  checkType!: SafetyCheckType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  unitId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @ApiPropertyOptional({ enum: OutputType })
  @IsOptional()
  @IsEnum(OutputType)
  outputType?: OutputType;

  @ApiPropertyOptional({ example: 'ABAGREEN_3_6EC' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  productKey?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  productVersion?: number;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  quantity?: string;

  @ApiPropertyOptional({
    example: '2026-12-15',
    description:
      'Ngày (YYYY-MM-DD) hoặc ISO datetime; nếu chỉ có ngày, mặc định 23:59 Asia/Ho_Chi_Minh.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  appliedAt?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Nhiều liều: hệ thống dùng liều cuối cùng (timestamp muộn nhất).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  doses?: string[];

  @ApiPropertyOptional({ example: 'VIETGAP_INTERNAL' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  criteriaKey?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  criteriaVersion?: number;

  @ApiPropertyOptional({ example: 'PESTICIDE_APPLICATION' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  actionType?: string;
}

export class SafetyStatusQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  unitId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @ApiPropertyOptional({ enum: OutputType })
  @IsOptional()
  @IsEnum(OutputType)
  outputType?: OutputType;
}

export class SafetyWindowsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  unitId?: string;
}
