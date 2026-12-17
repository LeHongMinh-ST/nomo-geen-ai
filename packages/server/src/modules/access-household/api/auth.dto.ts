import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: '0912345678' })
  @IsString()
  @MaxLength(160)
  loginIdentifier!: string;

  @ApiProperty({ example: 'MatKhau123' })
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  password!: string;

  @ApiProperty({ example: 'Nguyễn Thị Lan' })
  @IsString()
  @MaxLength(160)
  displayName!: string;

  @ApiProperty({ example: '01' })
  @IsString()
  @MaxLength(10)
  provinceCode!: string;

  @ApiProperty({ example: '00001' })
  @IsString()
  @MaxLength(10)
  communeCode!: string;

  @ApiPropertyOptional({ example: 'iPhone Safari' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceLabel?: string;
}

export class LoginDto {
  @ApiProperty({ example: '0912345678' })
  @IsString()
  loginIdentifier!: string;

  @ApiProperty({ example: 'MatKhau123' })
  @IsString()
  password!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceLabel?: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  refreshToken!: string;
}
