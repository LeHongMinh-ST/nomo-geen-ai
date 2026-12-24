import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export class AdminLoginDto {
  @ApiProperty({ example: 'admin@nomogreen.local' })
  @IsString()
  @MaxLength(160)
  email!: string;

  @ApiProperty({ example: 'MatKhauAdmin123' })
  @IsString()
  @MaxLength(200)
  password!: string;
}
