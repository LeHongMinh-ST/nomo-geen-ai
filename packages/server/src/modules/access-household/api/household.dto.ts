import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConsentType } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  HOUSEHOLD_GOALS,
  HOUSEHOLD_PROFILE_MAX_GOALS,
  SENSITIVE_GROUPS,
  TEXT_SCALES,
} from '../domain/household.js';

export class UpdateProfileDto {
  @ApiProperty({ example: 'Nguyễn Thị Lan' })
  @IsString()
  @MaxLength(160)
  displayName!: string;
}

export class UpdateLocationDto {
  @ApiProperty({ example: '01' })
  @IsString()
  @MaxLength(10)
  provinceCode!: string;

  @ApiProperty({ example: '00001' })
  @IsString()
  @MaxLength(10)
  communeCode!: string;
}

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ enum: TEXT_SCALES })
  @IsOptional()
  @IsIn(TEXT_SCALES)
  textScale?: 'normal' | 'large';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  voiceEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyWeather?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyDiagnosis?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyCapture?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;

  @ApiPropertyOptional({ example: '22:00', nullable: true })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietHoursStart?: string | null;

  @ApiPropertyOptional({ example: '06:00', nullable: true })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietHoursEnd?: string | null;
}

export class UpdateSafetyProfileDto {
  @ApiPropertyOptional({ type: Object, nullable: true })
  @IsOptional()
  @IsObject()
  safetyProfile?: Record<string, unknown> | null;
}

export class GrantConsentDto {
  @ApiProperty({ enum: ConsentType })
  @IsEnum(ConsentType)
  type!: ConsentType;

  @ApiProperty({ example: '2026-12-17' })
  @IsString()
  @MaxLength(40)
  version!: string;
}

export class UpdateHouseholdDto {
  @ApiPropertyOptional({ example: 'Nguyễn Thị Lan' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  displayName?: string;

  @ApiPropertyOptional({ example: '01' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  provinceCode?: string;

  @ApiPropertyOptional({ example: '00004' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  communeCode?: string;

  @ApiPropertyOptional({ enum: HOUSEHOLD_GOALS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(HOUSEHOLD_PROFILE_MAX_GOALS)
  @IsIn(HOUSEHOLD_GOALS, { each: true })
  goals?: string[];

  @ApiPropertyOptional({ enum: SENSITIVE_GROUPS, isArray: true })
  @IsOptional()
  @IsArray()
  @IsIn(SENSITIVE_GROUPS, { each: true })
  sensitiveGroups?: string[];
}
