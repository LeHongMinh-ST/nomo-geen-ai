import { ApiProperty } from '@nestjs/swagger';
import { MediaPurpose } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UploadMediaQueryDto {
  @ApiProperty({ enum: MediaPurpose })
  @IsEnum(MediaPurpose)
  purpose!: MediaPurpose;
}
