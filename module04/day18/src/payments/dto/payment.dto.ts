import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class RecordPaymentDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.TELEBIRR })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiProperty({ description: 'Amount in santim', example: 100000 })
  @IsInt()
  @Min(1)
  amountMinor!: number;

  @ApiPropertyOptional({ example: 'TXN-TB-99887766' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  externalReference?: string;
}

export class VerifyPaymentDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  approved!: boolean;
}

export class RefundPaymentDto {
  @ApiPropertyOptional({ example: 'Customer returned unopened item' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
