import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  ASSISTANT_MODALITIES,
  type AssistantAnswer,
  type AssistantClarification,
  type AssistantKind,
  type AssistantModality,
} from '../domain/assistant.types.js';

export class AssistantScreenContextDto {
  @ApiPropertyOptional({ example: 'home' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  screen?: string;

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

  @ApiPropertyOptional({ example: 'CROP_CABBAGE_SWEET' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  speciesId?: string;
}

export class AssistantChoiceDto {
  @ApiProperty({ example: 'ask_question' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  value!: string;

  @ApiPropertyOptional({ example: 'Hỏi thông tin' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

export class SendAssistantMessageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiPropertyOptional({
    description:
      'Tiếp tục CaptureSession đang mở của conversation (tuỳ chọn; nếu bỏ qua sẽ tự tìm theo conversationId).',
  })
  @IsOptional()
  @IsUUID()
  captureSessionId?: string;

  @ApiPropertyOptional({ example: 'msg-2026-12-18-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  clientMessageId?: string;

  @ApiPropertyOptional({
    example: 'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  transcript?: string;

  @ApiPropertyOptional({ enum: ASSISTANT_MODALITIES })
  @IsOptional()
  @IsIn(ASSISTANT_MODALITIES)
  modality?: AssistantModality;

  @ApiPropertyOptional({ type: AssistantScreenContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AssistantScreenContextDto)
  screenContext?: AssistantScreenContextDto;

  @ApiPropertyOptional({ type: AssistantChoiceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AssistantChoiceDto)
  choice?: AssistantChoiceDto;
}

export class AssistantAnswerDto implements AssistantAnswer {
  @ApiProperty()
  text!: string;

  @ApiProperty({ type: [Object] })
  citations!: unknown[];

  @ApiProperty({
    enum: ['GROUNDED', 'FALLBACK', 'ESCALATE', 'REFUSED'],
  })
  answerKind!: AssistantAnswer['answerKind'];

  @ApiPropertyOptional()
  modelVersion?: string;

  @ApiPropertyOptional()
  promptVersion?: string;

  @ApiPropertyOptional()
  kbVersion?: string;
}

export class AssistantClarificationOptionDto {
  @ApiProperty()
  value!: string;

  @ApiProperty()
  label!: string;
}

export class AssistantClarificationDto implements AssistantClarification {
  @ApiProperty()
  question!: string;

  @ApiProperty({ type: [AssistantClarificationOptionDto] })
  options!: AssistantClarification['options'];
}

export class AssistantMessageResponseDto {
  @ApiProperty({ enum: ['ANSWER', 'CLARIFY', 'PROPOSAL', 'BLOCKED'] })
  kind!: AssistantKind;

  @ApiProperty()
  conversationId!: string;

  @ApiPropertyOptional()
  messageId?: string;

  @ApiPropertyOptional()
  answerId?: string;

  @ApiPropertyOptional({ type: AssistantAnswerDto })
  answer?: AssistantAnswerDto;

  @ApiPropertyOptional({ type: AssistantClarificationDto })
  clarification?: AssistantClarificationDto;

  @ApiPropertyOptional()
  captureSessionId?: string;

  @ApiPropertyOptional()
  draftVersion?: number;

  @ApiPropertyOptional({ example: 'PRESCRIPTION_NOT_ALLOWED' })
  blockedReason?: string;

  @ApiPropertyOptional({ example: 'assistant.mvp1.1' })
  policyVersion?: string;
}
