import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OutputType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateCaptureSessionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  farmId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  unitId?: string;

  @ApiPropertyOptional({
    description:
      'Việc chăm sóc safetyRequired cần hoàn thành sau khi ghi nhận bón/phun.',
  })
  @IsOptional()
  @IsUUID()
  careTaskId?: string;

  @ApiPropertyOptional({ example: 'home' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  screen?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

export class ChipSelectionDto {
  @ApiProperty({ example: 'species' })
  @IsString()
  @MaxLength(80)
  slot!: string;

  @ApiProperty()
  @IsDefined()
  value!: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

export class SubmitCaptureTurnDto {
  @ApiPropertyOptional({ example: 'turn-01' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  clientTurnId?: string;

  @ApiPropertyOptional({ example: 'Hôm nay trồng 1 luống cải ngọt' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  transcript?: string;

  @ApiPropertyOptional({ enum: ['TEXT', 'VOICE', 'CHIP'] })
  @IsOptional()
  @IsIn(['TEXT', 'VOICE', 'CHIP'])
  modality?: 'TEXT' | 'VOICE' | 'CHIP';

  @ApiPropertyOptional({ type: ChipSelectionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChipSelectionDto)
  chip?: ChipSelectionDto;
}

export class RecordCareTaskApplicationDto {
  @ApiProperty({ example: 'TOLTRAVET_5' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  productKey!: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  productVersion?: number;

  @ApiProperty({ example: '2026-12-21' })
  @IsString()
  @MinLength(4)
  @MaxLength(40)
  appliedAt!: string;

  @ApiPropertyOptional({ example: '20 ml' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  quantity?: string;

  @ApiPropertyOptional({ enum: OutputType })
  @IsOptional()
  @IsEnum(OutputType)
  outputType?: OutputType;

  @ApiPropertyOptional({ example: 'FERTILIZING' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  actionType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ConfirmCaptureDto {
  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(0)
  draftVersion!: number;

  @ApiProperty({ example: 'capture-2026-12-17-001' })
  @IsString()
  @MinLength(8)
  @MaxLength(160)
  idempotencyKey!: string;
}

export class CorrectDraftFieldDto {
  @ApiProperty()
  @IsUUID()
  draftId!: string;

  @ApiProperty({ example: 'areaM2' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  path!: string;

  @ApiProperty()
  @IsDefined()
  value!: unknown;

  @ApiPropertyOptional({ enum: ['user_text', 'user_chip', 'user_voice'] })
  @IsOptional()
  @IsIn(['user_text', 'user_chip', 'user_voice'])
  source?: 'user_text' | 'user_chip' | 'user_voice';
}
