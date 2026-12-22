import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class WeatherImpactDto {
  @ApiProperty({ example: 'HEAVY_RAIN.CROP.LEAFY' })
  code!: string;

  @ApiProperty({
    enum: ['INFO', 'WATCH', 'WARNING', 'SEVERE'],
    example: 'WARNING',
  })
  severity!: string;

  @ApiProperty({ example: 'HEAVY_RAIN' })
  signal!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  recommendation!: string;

  @ApiProperty({ example: 'COVER_PLANTS' })
  action!: string;

  @ApiProperty({ example: 'weather-impact.v1' })
  policyVersion!: string;

  @ApiProperty({ nullable: true })
  unitId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  domain?: string | null;

  @ApiPropertyOptional({ nullable: true })
  speciesId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  speciesLabel?: string | null;

  @ApiPropertyOptional({ example: 'SEEDLING' })
  lifecycle?: string;

  @ApiPropertyOptional({ type: [String] })
  missingData?: string[];
}

export class WeatherImpactMissingDataDto {
  @ApiProperty()
  unitId!: string;

  @ApiProperty({ type: [String] })
  fields!: string[];
}

export class WeatherCurrentResponseDto {
  @ApiProperty()
  available!: boolean;

  @ApiPropertyOptional()
  reason?: string;

  @ApiProperty({ type: Object })
  location!: Record<string, unknown>;

  @ApiPropertyOptional({ type: Object })
  snapshot?: Record<string, unknown>;

  @ApiProperty({ type: [Object] })
  alerts!: Array<Record<string, unknown>>;

  @ApiPropertyOptional()
  stale?: boolean;

  @ApiProperty({ example: 'weather-impact.v1' })
  policyVersion!: string;

  @ApiProperty({ type: [String] })
  affectedUnitIds!: string[];

  @ApiProperty({ type: [WeatherImpactDto] })
  impacts!: WeatherImpactDto[];

  @ApiProperty({ type: [WeatherImpactMissingDataDto] })
  missingData!: WeatherImpactMissingDataDto[];
}

export class CurrentWeatherQueryDto {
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

  @ApiPropertyOptional({
    description: 'Vĩ độ đã làm tròn 2 chữ số thập phân.',
    minimum: -90,
    maximum: 90,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({
    description: 'Kinh độ đã làm tròn 2 chữ số thập phân.',
    minimum: -180,
    maximum: 180,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}

export class IngestWeatherAlertDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  provinceCodes?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  communeCodes?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  severity?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(240)
  title!: string;

  @ApiProperty()
  @IsString()
  message!: string;

  @ApiProperty()
  @IsISO8601()
  validFrom!: string;

  @ApiProperty()
  @IsISO8601()
  validTo!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  externalAlertId?: string;
}

export class IngestWeatherDto {
  @ApiProperty()
  @IsString()
  @MaxLength(10)
  provinceCode!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(10)
  communeCode!: string;

  @ApiProperty()
  @IsISO8601()
  observedAt!: string;

  @ApiProperty()
  @IsISO8601()
  validFrom!: string;

  @ApiProperty()
  @IsISO8601()
  validUntil!: string;

  @ApiProperty({ type: Object })
  @IsObject()
  current!: Record<string, unknown>;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  hourly?: unknown[];

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  daily?: unknown[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({ type: [IngestWeatherAlertDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IngestWeatherAlertDto)
  alerts?: IngestWeatherAlertDto[];
}
