import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateProductDto {
  @ApiProperty({ example: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d' })
  @IsUUID()
  categoryId!: string;

  @ApiProperty({ example: 'SHG-COF-100' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  sku!: string;

  @ApiProperty({ example: 'Harar Longberry Coffee 500g' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @ApiProperty({ example: 'harar-longberry-coffee-500g' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  slug!: string;

  @ApiProperty({
    example: 'Rich chocolate and blueberry notes from East Hararghe.',
  })
  @IsString()
  @MinLength(5)
  @MaxLength(4000)
  description!: string;

  @ApiProperty({
    description: 'Price in santim (1 ETB = 100 santim)',
    example: 95000,
  })
  @IsInt()
  @Min(0)
  priceMinor!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
