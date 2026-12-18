import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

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
}

export class SkipCareTaskDto {
  @ApiPropertyOptional({ example: 'Trời mưa nên chưa tưới' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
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
}
