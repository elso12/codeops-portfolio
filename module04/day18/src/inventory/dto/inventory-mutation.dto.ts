import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class RestockInventoryDto {
  @ApiProperty({ minimum: 1, example: 25 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty({ example: 'Supplier shipment #42' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  reason!: string;
}

export class AdjustInventoryDto {
  @ApiProperty({
    description: 'Signed delta to on_hand (positive or negative)',
    example: -2,
  })
  @IsInt()
  deltaOnHand!: number;

  @ApiProperty({ example: 'Damaged units removed during cycle count' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  reason!: string;
}
