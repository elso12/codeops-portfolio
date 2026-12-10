import { ConflictException } from '@nestjs/common';
import { OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';

export type StockTransitionAction = 'NONE' | 'FULFILL' | 'RELEASE';

export interface OrderTransitionInput {
  currentStatus: OrderStatus;
  targetStatus: OrderStatus;
  paymentMethod: PaymentMethod;
  currentPaymentStatus: PaymentStatus;
}

export interface OrderTransitionResult {
  nextOrderStatus: OrderStatus;
  nextPaymentStatus: PaymentStatus;
  stockAction: StockTransitionAction;
}

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
  [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [OrderStatus.REFUNDED],
  [OrderStatus.CANCELLED]: [OrderStatus.REFUNDED],
  [OrderStatus.REFUNDED]: [],
};

export function validateOrderTransition(
  input: OrderTransitionInput,
): OrderTransitionResult {
  const { currentStatus, targetStatus, paymentMethod, currentPaymentStatus } =
    input;

  if (currentStatus === targetStatus) {
    throw new ConflictException(`Order is already in ${currentStatus} status`);
  }

  const allowedTargets = ALLOWED_ORDER_TRANSITIONS[currentStatus] ?? [];
  if (!allowedTargets.includes(targetStatus)) {
    throw new ConflictException(
      `Invalid order transition from ${currentStatus} to ${targetStatus}`,
    );
  }

  let nextPaymentStatus = currentPaymentStatus;
  let stockAction: StockTransitionAction = 'NONE';

  if (targetStatus === OrderStatus.CONFIRMED) {
    if (
      paymentMethod !== PaymentMethod.COD &&
      currentPaymentStatus !== PaymentStatus.COMPLETED
    ) {
      throw new ConflictException(
        `Prepaid order (${paymentMethod}) requires COMPLETED payment before CONFIRMED`,
      );
    }
  }

  if (targetStatus === OrderStatus.SHIPPED) {
    stockAction = 'FULFILL';
  }

  if (targetStatus === OrderStatus.DELIVERED) {
    if (paymentMethod === PaymentMethod.COD) {
      nextPaymentStatus = PaymentStatus.COMPLETED;
    } else if (currentPaymentStatus !== PaymentStatus.COMPLETED) {
      throw new ConflictException(
        'Cannot mark prepaid order DELIVERED without COMPLETED payment',
      );
    }
  }

  if (targetStatus === OrderStatus.CANCELLED) {
    // Stock was only reserved (not yet fulfilled) in PENDING/CONFIRMED/PROCESSING
    stockAction = 'RELEASE';
  }

  if (targetStatus === OrderStatus.REFUNDED) {
    if (currentPaymentStatus !== PaymentStatus.REFUNDED) {
      throw new ConflictException(
        'Order cannot be REFUNDED until payment is REFUNDED',
      );
    }
  }

  return {
    nextOrderStatus: targetStatus,
    nextPaymentStatus,
    stockAction,
  };
}
