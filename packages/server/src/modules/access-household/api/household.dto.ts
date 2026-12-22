import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConsentType, HouseholdStatus } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  HOUSEHOLD_GOALS,
  type HouseholdGoal,
  SENSITIVE_GROUPS,
  type SensitiveGroup,
} from '../../../shared/household/household-profile.js';
import { TEXT_SCALES } from '../domain/household.js';

export class UpdateProfileDto {
  @ApiProperty({ example: 'Nguyễn Thị Lan' })
  @IsString()
  @MaxLength(160)
  displayName!: string;
}

export class UpdateLocationDto {
  @ApiProperty({ example: '01' })
  @IsString()
  @MaxLength(10)
  provinceCode!: string;

  @ApiProperty({ example: '00004' })
  @IsString()
  @MaxLength(10)
  communeCode!: string;
}

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ enum: TEXT_SCALES })
  @IsOptional()
  @IsIn(TEXT_SCALES)
  textScale?: 'normal' | 'large';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  voiceEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyWeather?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyDiagnosis?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyCapture?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;

  @ApiPropertyOptional({ example: '22:00', nullable: true })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietHoursStart?: string | null;

  @ApiPropertyOptional({ example: '06:00', nullable: true })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  quietHoursEnd?: string | null;
}

export class UpdateSafetyProfileDto {
  @ApiPropertyOptional({ type: Object, nullable: true })
  @IsOptional()
  @IsObject()
  safetyProfile?: Record<string, unknown> | null;
}

export class GrantConsentDto {
  @ApiProperty({ enum: ConsentType })
  @IsEnum(ConsentType)
  type!: ConsentType;

  @ApiProperty({ example: '2026-12-17' })
  @IsString()
  @MaxLength(40)
  version!: string;
}

export class UpdateHouseholdDto {
  @ApiPropertyOptional({
    example: 'Nguyễn Thị Lan',
    description: 'Tên người/hộ; được trim, 1–160 ký tự.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  displayName?: string;

  @ApiPropertyOptional({
    example: '01',
    description: 'Mã tỉnh/thành 2 cấp; gửi đủ cặp với communeCode.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  provinceCode?: string;

  @ApiPropertyOptional({
    example: '00004',
    description: 'Mã xã/phường 2 cấp; gửi đủ cặp với provinceCode.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  communeCode?: string;

  @ApiPropertyOptional({
    enum: HOUSEHOLD_GOALS,
    isArray: true,
    description:
      'Mã mục tiêu chuẩn; tối đa 4, tự dedupe/chuẩn hóa lowercase. Giá trị lạ trả INVALID_HOUSEHOLD_GOAL.',
  })
  @IsOptional()
  goals?: HouseholdGoal[];

  @ApiPropertyOptional({
    enum: SENSITIVE_GROUPS,
    isArray: true,
    description:
      'Mã nhóm cần chú ý chuẩn; tự dedupe/chuẩn hóa lowercase. Giá trị lạ trả INVALID_SENSITIVE_GROUP.',
  })
  @IsOptional()
  sensitiveGroups?: SensitiveGroup[];
}

export class HouseholdDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  ownerAccountId!: string;

  @ApiProperty({ example: 'Nguyễn Thị Lan' })
  displayName!: string;

  @ApiProperty({ example: '01' })
  provinceCode!: string;

  @ApiProperty({ example: '00004' })
  communeCode!: string;

  @ApiProperty({ enum: TEXT_SCALES })
  textScale!: string;

  @ApiProperty()
  voiceEnabled!: boolean;

  @ApiProperty()
  notifyWeather!: boolean;

  @ApiProperty()
  notifyDiagnosis!: boolean;

  @ApiProperty()
  notifyCapture!: boolean;

  @ApiProperty()
  reminderEnabled!: boolean;

  @ApiPropertyOptional({ example: '22:00', nullable: true })
  quietHoursStart?: string | null;

  @ApiPropertyOptional({ example: '06:00', nullable: true })
  quietHoursEnd?: string | null;

  @ApiProperty({
    enum: HOUSEHOLD_GOALS,
    isArray: true,
    example: ['family_food', 'safe_produce'],
  })
  goals!: HouseholdGoal[];

  @ApiProperty({
    enum: SENSITIVE_GROUPS,
    isArray: true,
    example: ['children', 'elderly'],
  })
  sensitiveGroups!: SensitiveGroup[];

  @ApiPropertyOptional({ type: Object, nullable: true })
  safetyProfile?: Record<string, unknown> | null;

  @ApiProperty({ enum: HouseholdStatus })
  status!: HouseholdStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class ConsentDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  householdId!: string;

  @ApiProperty({ enum: ConsentType })
  type!: ConsentType;

  @ApiProperty({ example: '2026-12-17' })
  version!: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  grantedAt?: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  revokedAt?: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class HouseholdResponseDto {
  @ApiProperty({ type: HouseholdDto })
  household!: HouseholdDto;

  @ApiProperty({ type: [ConsentDto] })
  consents!: ConsentDto[];
}
