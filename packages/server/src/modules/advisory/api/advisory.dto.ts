import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FeedbackRating, MessageModality, OutputType } from '@prisma/client';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AskQuestionDto {
  @ApiProperty({ example: 'Sâu tơ trên cải ngọt xử lý thế nào?' })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  question!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiPropertyOptional({ example: 'CROP_CABBAGE_SWEET' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  speciesId?: string;

  @ApiPropertyOptional({ enum: MessageModality })
  @IsOptional()
  @IsEnum(MessageModality)
  modality?: MessageModality;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  screen?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  unitId?: string;

  @ApiPropertyOptional({ enum: OutputType })
  @IsOptional()
  @IsEnum(OutputType)
  outputType?: OutputType;
}

export class AnswerFeedbackDto {
  @ApiProperty({ enum: FeedbackRating })
  @IsEnum(FeedbackRating)
  rating!: FeedbackRating;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  reasonCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
