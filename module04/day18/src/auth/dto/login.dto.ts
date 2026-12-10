import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'abebe@sheger.et' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Sheger@2026!' })
  @IsString()
  @MinLength(1)
  password!: string;
}
