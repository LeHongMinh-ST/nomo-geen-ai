import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConsentType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { TEXT_SCALES } from '../domain/household.js';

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
