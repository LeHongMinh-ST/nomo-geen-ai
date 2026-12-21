import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DiagnosisDomain,
  DiagnosisRating,
  DiagnosisStatus,
} from '@prisma/client';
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

  @ApiPropertyOptional({
    enum: DiagnosisDomain,
    description:
      'Lĩnh vực chẩn đoán; nếu gửi cùng unit phải khớp domain của unit.',
  })
  @IsOptional()
  @IsEnum(DiagnosisDomain)
  domain?: DiagnosisDomain;

  @ApiPropertyOptional({
    description:
      'Đơn vị sản xuất thuộc hộ; nếu bỏ trống site/species sẽ được suy ra từ unit.',
  })
  @IsOptional()
  @IsUUID()
  unitId?: string;

  @ApiPropertyOptional({
    description:
      'Khu vực sản xuất thuộc hộ; phải khớp site của unit nếu gửi cả hai.',
  })
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @ApiPropertyOptional({
    description:
      'Cuộc trò chuyện Assistant là nguồn tạo ca (phải thuộc cùng hộ).',
  })
  @IsOptional()
  @IsUUID()
  originConversationId?: string;

  @ApiPropertyOptional({
    description:
      'Idempotency key tuỳ chọn (unique theo hộ). Retry cùng key trả lại ca cũ thay vì tạo ca trùng.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;

  @ApiPropertyOptional({
    description:
      'Alias tương thích cho idempotencyKey; nếu gửi cả hai phải giống nhau.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  clientRequestId?: string;
}

export class SelectDiagnosisCandidateDto {
  @ApiProperty()
  @IsUUID()
  selectedCandidateId!: string;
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

export class DiagnosisCandidateResponseDto {
  @ApiProperty()
  candidateId!: string;

  @ApiPropertyOptional({ nullable: true })
  profileId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  knowledgeVersion!: number | null;

  @ApiProperty()
  label!: string;

  @ApiProperty()
  confidence!: number;

  @ApiPropertyOptional({ nullable: true })
  severity!: string | null;

  @ApiProperty({ type: [String] })
  observedSymptoms!: string[];

  @ApiProperty({ type: [String] })
  adviceRefs!: string[];

  @ApiProperty()
  chemicalAllowed!: boolean;

  @ApiProperty()
  rank!: number;
}

export class DiagnosisCaseResponseDto {
  @ApiProperty()
  caseId!: string;

  @ApiProperty({ enum: DiagnosisStatus })
  status!: DiagnosisStatus;

  @ApiProperty({ enum: DiagnosisDomain })
  subjectDomain!: DiagnosisDomain;

  @ApiPropertyOptional({ nullable: true })
  unitId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  siteId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  speciesId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  originConversationId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  selectedCandidateId!: string | null;

  @ApiProperty({ type: [String] })
  mediaIds!: string[];

  @ApiPropertyOptional({ nullable: true, type: Object })
  quality!: Record<string, unknown> | null;

  @ApiProperty({ type: [DiagnosisCandidateResponseDto] })
  candidates!: DiagnosisCandidateResponseDto[];

  @ApiProperty()
  disclaimer!: string;

  @ApiPropertyOptional({ nullable: true })
  disclaimerVersion!: string | null;

  @ApiPropertyOptional({ nullable: true })
  modelVersion!: string | null;

  @ApiPropertyOptional({ nullable: true })
  kbVersion!: string | null;

  @ApiPropertyOptional({ nullable: true })
  policyVersion!: string | null;

  @ApiPropertyOptional({ nullable: true })
  errorCode!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiPropertyOptional({ nullable: true })
  completedAt!: Date | null;
}

export class DiagnosisFeedbackResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  caseId!: string;

  @ApiProperty()
  householdId!: string;

  @ApiProperty({ enum: DiagnosisRating })
  rating!: DiagnosisRating;

  @ApiPropertyOptional({ nullable: true })
  actualResult!: string | null;

  @ApiPropertyOptional({ nullable: true })
  note!: string | null;

  @ApiProperty()
  createdAt!: Date;
}
