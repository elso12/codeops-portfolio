import {
  Body,
  Controller,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Payment, UserRole } from '@prisma/client';
import type { Request } from 'express';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  RecordPaymentDto,
  RefundPaymentDto,
  VerifyPaymentDto,
} from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid Bearer token' })
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('orders/:id/payments')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique key to guarantee idempotent payment recording',
  })
  @ApiOperation({
    summary: 'Record a payment reference for an order (idempotent)',
  })
  @ApiCreatedResponse({ description: 'Payment recorded' })
  @ApiBadRequestResponse({
    description: 'Missing Idempotency-Key or amount mismatch',
  })
  @ApiNotFoundResponse({ description: 'Order not found' })
  @ApiConflictResponse({
    description: 'Order cancelled/refunded or payment already completed',
  })
  @ApiUnprocessableEntityResponse({
    description: 'Idempotency-Key reused with different payload',
  })
  recordPayment(
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: RecordPaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<Payment> {
    return this.paymentsService.recordPayment({
      userId: user.userId,
      orderId,
      dto,
      idempotencyKey,
      requestId: req.requestId,
    });
  }

  @Post('payments/:id/verify')
  @Roles(UserRole.ADMIN, UserRole.ORDER_MANAGER)
  @ApiOperation({
    summary: 'Verify or reject a pending payment (Admin/Order Manager)',
  })
  @ApiCreatedResponse({ description: 'Payment verified or rejected' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN or ORDER_MANAGER role' })
  @ApiNotFoundResponse({ description: 'Payment not found' })
  @ApiConflictResponse({ description: 'Payment is not in PENDING status' })
  verifyPayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() dto: VerifyPaymentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<Payment> {
    return this.paymentsService.verifyPayment({
      paymentId,
      dto,
      actorUserId: actor.userId,
      requestId: req.requestId,
    });
  }

  @Post('payments/:id/refund')
  @Roles(UserRole.ADMIN, UserRole.ORDER_MANAGER)
  @ApiOperation({
    summary: 'Create immutable refund record for a completed payment',
  })
  @ApiCreatedResponse({ description: 'Immutable refund record created' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN or ORDER_MANAGER role' })
  @ApiNotFoundResponse({ description: 'Payment not found' })
  @ApiConflictResponse({
    description: 'Only COMPLETED unrefunded payments can be refunded',
  })
  refundPayment(
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body() dto: RefundPaymentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ): Promise<Payment> {
    return this.paymentsService.refundPayment({
      paymentId,
      dto,
      actorUserId: actor.userId,
      requestId: req.requestId,
    });
  }
}
