import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FarmType, ProductionDomain, SiteType } from '@prisma/client';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateFarmDto {
  @ApiProperty({ example: 'Vườn nhà Lan' })
  @IsString()
  @MaxLength(160)
  displayName!: string;

  @ApiPropertyOptional({ enum: FarmType })
  @IsOptional()
  @IsEnum(FarmType)
  type?: FarmType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  provinceCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  communeCode?: string;
}

export class CorrectEventDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class PatchFarmProfileDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  profileVersion!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  displayName?: string;

  @ApiPropertyOptional({ enum: FarmType })
  @IsOptional()
  @IsEnum(FarmType)
  type?: FarmType;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED'])
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  provinceCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  communeCode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @IsPositive()
  areaM2?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  purpose?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  soilType?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  soilNotes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  baselineInputNote?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  expectedStartAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  waterSource?: string | null;

  @ApiPropertyOptional({ enum: ['user_text', 'user_voice', 'user_chip'] })
  @IsOptional()
  @IsIn(['user_text', 'user_voice', 'user_chip'])
  source?: 'user_text' | 'user_voice' | 'user_chip';
}

export class PatchProductionUnitDto {
  @ApiPropertyOptional({ enum: ProductionDomain })
  @IsOptional()
  @IsEnum(ProductionDomain)
  domain?: ProductionDomain;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  speciesId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  speciesLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  variety?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  purpose?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  plantingMethod?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  startDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @IsPositive()
  areaM2?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @IsPositive()
  plantCount?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @IsPositive()
  stockCount?: number | null;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'HARVESTED', 'CLOSED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'HARVESTED', 'CLOSED'])
  status?: string;
}

export class PatchSiteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional({ enum: SiteType })
  @IsOptional()
  @IsEnum(SiteType)
  type?: SiteType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @IsPositive()
  areaM2?: number | null;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED'])
  status?: string;
}
