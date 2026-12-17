import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export class TranscribeSpeechDto {
  @ApiProperty()
  @IsUUID()
  mediaAssetId!: string;
}

export class SynthesizeSpeechDto {
  @ApiProperty({ example: 'Tưới 500ml nước cho luống cải ngọt.' })
  @IsString()
  @MinLength(1)
  text!: string;

  @ApiPropertyOptional({ example: 'alloy' })
  @IsOptional()
  @IsString()
  voice?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsNumber()
  speed?: number;

  @ApiPropertyOptional({ example: 'vi' })
  @IsOptional()
  @IsString()
  lang?: string;
}
