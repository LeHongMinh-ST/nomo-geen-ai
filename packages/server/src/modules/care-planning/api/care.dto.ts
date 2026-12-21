import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OutputType } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CareWeatherSuggestionDto {
  @ApiProperty()
  taskId!: string;

  @ApiProperty()
  planId!: string;

  @ApiProperty()
  unitId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  taskType!: string;

  @ApiProperty({ example: '2026-12-18' })
  dueDate!: string;

  @ApiProperty({ nullable: true, example: '07:00' })
  dueTime!: string | null;

  @ApiProperty({ enum: ['DELAY', 'SKIP', 'ADJUST_CONTENT'] })
  action!: string;

  @ApiProperty({ example: 'HEAVY_RAIN.CROP.LEAFY' })
  impactCode!: string;

  @ApiProperty({ enum: ['INFO', 'WATCH', 'WARNING', 'SEVERE'] })
  impactSeverity!: string;

  @ApiProperty({ example: 'HEAVY_RAIN' })
  signal!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty()
  recommendation!: string;

  @ApiProperty({ example: 'weather-impact.v1' })
  policyVersion!: string;

  @ApiProperty({ example: true })
  proposalOnly!: boolean;
}

export class CareWeatherSuggestionsResponseDto {
  @ApiProperty({ example: 'weather-impact.v1' })
  policyVersion!: string;

  @ApiProperty({ example: 'Asia/Ho_Chi_Minh' })
  timezone!: string;

  @ApiProperty({ example: '2026-12-18' })
  date!: string;

  @ApiProperty()
  generatedAt!: string;

  @ApiProperty({ example: true })
  proposalOnly!: boolean;

  @ApiProperty({ type: [String] })
  affectedUnitIds!: string[];

  @ApiProperty({ type: [CareWeatherSuggestionDto] })
  suggestions!: CareWeatherSuggestionDto[];
}

export class CompleteCareTaskDto {
  @ApiPropertyOptional({
    example: 'care-task-complete-2026-12-18-001',
    description:
      'Gửi lại cùng key sẽ trả kết quả cũ, không tạo EventLog trùng.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(160)
  idempotencyKey?: string;

  @ApiPropertyOptional({
    enum: OutputType,
    description:
      'Loại sản phẩm thu hoạch cho task an toàn (bắt buộc với một số đơn vị chăn nuôi).',
  })
  @IsOptional()
  @IsEnum(OutputType)
  outputType?: OutputType;
}

export class SkipCareTaskDto {
  @ApiPropertyOptional({ example: 'Trời mưa nên chưa tưới' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({
    example: 'care-skip-2026-12-18-001',
    description:
      'Gửi lại cùng key khi đã SKIPPED trả kết quả hiện tại, không ghi đè lý do.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(160)
  idempotencyKey?: string;
}

export class RescheduleCareTaskDto {
  @ApiProperty({ example: '2026-12-20' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Ngày đến hạn cần theo định dạng YYYY-MM-DD.',
  })
  dueDate!: string;

  @ApiPropertyOptional({ example: '07:00', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'Giờ đến hạn cần theo định dạng HH:MM.',
  })
  dueTime?: string | null;

  @ApiProperty({ example: 1, description: 'Phiên bản task để tránh ghi đè.' })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiPropertyOptional({
    example: 'care-reschedule-2026-12-18-001',
    description:
      'Gửi lại cùng key/target sau khi mất phản hồi trả kết quả hiện tại (replay), không tăng version lần 2.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(160)
  idempotencyKey?: string;
}
