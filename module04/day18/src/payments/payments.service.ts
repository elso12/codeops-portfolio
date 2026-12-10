import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Payment, PaymentStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../common/services/audit.service';
import { IdempotencyService } from '../common/services/idempotency.service';
import { CustomersService } from '../customers/customers.service';
import {
  RecordPaymentDto,
  RefundPaymentDto,
  VerifyPaymentDto,
} from './dto/payment.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customersService: CustomersService,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditService: AuditService,
  ) {}

  async recordPayment(params: {
    userId: string;
    orderId: string;
    dto: RecordPaymentDto;
    idempotencyKey: string | undefined;
    requestId?: string;
  }): Promise<Payment> {
    const { userId, orderId, dto, idempotencyKey, requestId } = params;

    const result = await this.idempotencyService.execute<Payment>({
      key: idempotencyKey,
      userId,
      route: `POST:/orders/${orderId}/payments`,
      payload: dto,
      statusCodeOnSuccess: 201,
      handler: async () => {
        const customer =
          await this.customersService.getCustomerByUserId(userId);

        // 404-not-403 ownership check
        const order = await this.prisma.order.findFirst({
          where: { id: orderId, customerId: customer.id },
        });
        if (!order) {
          throw new NotFoundException('Order not found');
        }

        if (
          order.status === OrderStatus.CANCELLED ||
          order.status === OrderStatus.REFUNDED
        ) {
          throw new ConflictException(
            `Cannot record payment for order in ${order.status} status`,
          );
        }

        if (order.paymentStatus === PaymentStatus.COMPLETED) {
          throw new ConflictException('Order payment is already completed');
        }

        if (dto.amountMinor !== order.totalMinor) {
          throw new BadRequestException(
            `Payment amount (${dto.amountMinor}) must match order total (${order.totalMinor})`,
          );
        }

        return this.prisma.$transaction(async (tx) => {
          const payment = await tx.payment.create({
            data: {
              orderId: order.id,
              method: dto.method,
              status: PaymentStatus.PENDING,
              amountMinor: dto.amountMinor,
              externalReference: dto.externalReference ?? null,
            },
          });

          await this.auditService.log(
            {
              actorUserId: userId,
              action: 'PAYMENT_RECORDED',
              entityType: 'Payment',
              entityId: payment.id,
              metadata: {
                orderId: order.id,
                method: dto.method,
                amountMinor: dto.amountMinor,
              },
              requestId,
            },
            tx,
          );

          return payment;
        });
      },
    });

    return result.body;
  }

  async verifyPayment(params: {
    paymentId: string;
    dto: VerifyPaymentDto;
    actorUserId: string;
    requestId?: string;
  }): Promise<Payment> {
    const { paymentId, dto, actorUserId, requestId } = params;

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { order: true },
      });
      if (!payment || payment.isRefund) {
        throw new NotFoundException('Payment not found');
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new ConflictException(
          `Payment is already in ${payment.status} status`,
        );
      }

      const nextStatus = dto.approved
        ? PaymentStatus.COMPLETED
        : PaymentStatus.FAILED;

      const updated = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: nextStatus,
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
        },
      });

      await tx.order.update({
        where: { id: payment.orderId },
        data: { paymentStatus: nextStatus },
      });

      await this.auditService.log(
        {
          actorUserId,
          action: dto.approved ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED',
          entityType: 'Payment',
          entityId: paymentId,
          metadata: { orderId: payment.orderId, status: nextStatus },
          requestId,
        },
        tx,
      );

      return updated;
    });
  }

  async refundPayment(params: {
    paymentId: string;
    dto: RefundPaymentDto;
    actorUserId: string;
    requestId?: string;
  }): Promise<Payment> {
    const { paymentId, dto, actorUserId, requestId } = params;

    return this.prisma.$transaction(async (tx) => {
      const parent = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { refunds: true },
      });
      if (!parent || parent.isRefund) {
        throw new NotFoundException('Payment not found');
      }

      if (parent.status !== PaymentStatus.COMPLETED) {
        throw new ConflictException('Only COMPLETED payments can be refunded');
      }

      if (parent.refunds.length > 0) {
        throw new ConflictException('Payment has already been refunded');
      }

      const refundRecord = await tx.payment.create({
        data: {
          orderId: parent.orderId,
          method: parent.method,
          status: PaymentStatus.REFUNDED,
          amountMinor: parent.amountMinor,
          isRefund: true,
          parentPaymentId: parent.id,
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
          externalReference: dto.reason ?? 'Staff refund',
        },
      });

      await tx.order.update({
        where: { id: parent.orderId },
        data: {
          paymentStatus: PaymentStatus.REFUNDED,
          status: OrderStatus.REFUNDED,
        },
      });

      await this.auditService.log(
        {
          actorUserId,
          action: 'PAYMENT_REFUNDED',
          entityType: 'Payment',
          entityId: refundRecord.id,
          metadata: {
            parentPaymentId: parent.id,
            orderId: parent.orderId,
            amountMinor: parent.amountMinor,
            reason: dto.reason,
          },
          requestId,
        },
        tx,
      );

      return refundRecord;
    });
  }
}
