import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DiagnosisRating } from '@prisma/client';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateDiagnosisCaseDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('all', { each: true })
  mediaIds!: string[];

  @ApiPropertyOptional({ example: 'CROP_CABBAGE_SWEET' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  speciesId?: string;
}

export class DiagnosisFeedbackDto {
  @ApiProperty({ enum: DiagnosisRating })
  @IsEnum(DiagnosisRating)
  rating!: DiagnosisRating;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  actualResult?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
