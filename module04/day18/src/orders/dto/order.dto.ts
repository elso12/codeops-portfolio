import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus, PaymentMethod } from '@prisma/client';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateOrderDto {
  @ApiProperty({ example: '61ea3c45-2353-42e3-8f30-e5370838789e' })
  @IsUUID()
  addressId!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.COD })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ example: 'Call on arrival at Bole gate' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class TransitionOrderDto {
  @ApiProperty({ enum: OrderStatus, example: OrderStatus.CONFIRMED })
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @ApiPropertyOptional({ example: 'Verified payment and packed items' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
