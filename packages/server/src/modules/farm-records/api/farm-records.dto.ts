import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FarmType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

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
