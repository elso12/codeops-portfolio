import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAddressDto {
  @ApiProperty({ example: 'Home' })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  label!: string;

  @ApiProperty({ example: 'Addis Ababa' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city!: string;

  @ApiProperty({ example: 'Bole' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  subCity!: string;

  @ApiPropertyOptional({ example: '03' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  woreda?: string;

  @ApiProperty({ example: 'Bole Medhanialem, House 104' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  streetLine!: string;

  @ApiProperty({ example: '+251911223344' })
  @IsString()
  @MinLength(9)
  @MaxLength(20)
  phone!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
