import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  KnowledgeKind,
  KnowledgeStatus,
  ProductionDomain,
  ReferenceKind,
  UnansweredStatus,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateKnowledgeItemDto {
  @ApiPropertyOptional({ description: 'Mã nguồn ngoài để import idempotent.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  externalId?: string;

  @ApiProperty({ enum: KnowledgeKind })
  @IsEnum(KnowledgeKind)
  kind!: KnowledgeKind;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(240)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  summary!: string;

  @ApiProperty({ type: [Object] })
  @IsArray()
  content!: unknown[];

  @ApiProperty({ type: Object })
  @IsObject()
  scope!: Record<string, unknown>;

  @ApiProperty({ type: [Object] })
  @IsArray()
  @ArrayMinSize(1)
  sources!: unknown[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  validFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  validTo?: string;
}

export class UpdateKnowledgeItemDto {
  @ApiPropertyOptional({ enum: KnowledgeKind })
  @IsOptional()
  @IsEnum(KnowledgeKind)
  kind?: KnowledgeKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  content?: unknown[];

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  scope?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  sources?: unknown[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  validFrom?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  validTo?: string | null;
}

export class ImportKnowledgeDto {
  @ApiPropertyOptional({ enum: ['json', 'jsonl', 'markdown'] })
  @IsOptional()
  @IsIn(['json', 'jsonl', 'markdown'])
  format?: 'json' | 'jsonl' | 'markdown';

  @ApiPropertyOptional({
    description:
      'Nội dung JSON/JSONL/Markdown. Bỏ trống nếu gửi items trực tiếp.',
  })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  items?: unknown[];

  @ApiPropertyOptional({ enum: ['DRAFT', 'REVIEW'] })
  @IsOptional()
  @IsIn(['DRAFT', 'REVIEW'])
  targetStatus?: 'DRAFT' | 'REVIEW';
}

export class ReindexKnowledgeEmbeddingsDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('all', { each: true })
  itemIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  limit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  force?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  batchSize?: number;
}

export class ListEmbeddingItemsQueryDto {
  @ApiPropertyOptional({ description: 'Số item tối đa trả về (mặc định 100).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class KnowledgeSearchDebugDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  question!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  speciesId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  regionCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number;
}

export class ListKnowledgeQueryDto {
  @ApiPropertyOptional({ enum: KnowledgeStatus })
  @IsOptional()
  @IsEnum(KnowledgeStatus)
  status?: KnowledgeStatus;
}

export class IngestKnowledgeChunksDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  knowledgeVersion?: number;

  @ApiProperty({ type: Object })
  @IsObject()
  embedding!: Record<string, unknown>;

  @ApiProperty({ type: [Object] })
  @IsArray()
  @ArrayMinSize(1)
  chunks!: unknown[];
}

export class ListSpeciesQueryDto {
  @ApiPropertyOptional({ enum: ProductionDomain })
  @IsOptional()
  @IsEnum(ProductionDomain)
  domain?: ProductionDomain;
}

export class CreatePestDiseaseProfileDto {
  @ApiPropertyOptional({
    description:
      'KnowledgeItem PEST_DISEASE liên kết (bare id cross-context). Bỏ trống để giữ tương thích profile độc lập.',
  })
  @IsOptional()
  @IsUUID()
  knowledgeItemId?: string;

  @ApiPropertyOptional({
    description:
      'Phiên bản KnowledgeItem tại thời điểm liên kết; nếu gửi phải khớp version hiện tại của item.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  knowledgeVersion?: number;

  @ApiPropertyOptional({
    enum: ProductionDomain,
    default: 'CROP',
    description: 'Lĩnh vực sản xuất của hồ sơ bệnh.',
  })
  @IsOptional()
  @IsEnum(ProductionDomain)
  domain?: ProductionDomain;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  speciesIds!: string[];

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  commonName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  scientificName?: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  symptomTags!: string[];

  @ApiProperty()
  @IsString()
  severity!: string;

  @ApiProperty()
  @IsString()
  spreadRisk!: string;

  @ApiProperty({ type: [Object] })
  @IsArray()
  ipmSteps!: unknown[];

  @ApiProperty({ type: [Object] })
  @IsArray()
  @ArrayMinSize(1)
  sources!: unknown[];

  @ApiProperty({ type: Object })
  @IsObject()
  scope!: Record<string, unknown>;
}

export class CreateReferenceEntryDto {
  @ApiProperty({ enum: ReferenceKind })
  @IsEnum(ReferenceKind)
  kind!: ReferenceKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  code?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  parentCode?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  aliases?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isGeneric?: boolean;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class TriageUnansweredDto {
  @ApiPropertyOptional({ enum: UnansweredStatus })
  @IsOptional()
  @IsEnum(UnansweredStatus)
  status?: UnansweredStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedTo?: string | null;
}

export class ListUnansweredQueryDto {
  @ApiPropertyOptional({ enum: UnansweredStatus })
  @IsOptional()
  @IsEnum(UnansweredStatus)
  status?: UnansweredStatus;
}
