import { ConflictException } from '@nestjs/common';
import { OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import { validateOrderTransition } from './order-state-machine';

describe('validateOrderTransition (Joint Order & Payment State Machine)', () => {
  it('allows COD order confirmation while payment is PENDING', () => {
    const res = validateOrderTransition({
      currentStatus: OrderStatus.PENDING,
      targetStatus: OrderStatus.CONFIRMED,
      paymentMethod: PaymentMethod.COD,
      currentPaymentStatus: PaymentStatus.PENDING,
    });
    expect(res).toEqual({
      nextOrderStatus: OrderStatus.CONFIRMED,
      nextPaymentStatus: PaymentStatus.PENDING,
      stockAction: 'NONE',
    });
  });

  it('rejects prepaid order confirmation when payment is PENDING', () => {
    expect(() =>
      validateOrderTransition({
        currentStatus: OrderStatus.PENDING,
        targetStatus: OrderStatus.CONFIRMED,
        paymentMethod: PaymentMethod.TELEBIRR,
        currentPaymentStatus: PaymentStatus.PENDING,
      }),
    ).toThrow(ConflictException);
  });

  it('allows prepaid order confirmation when payment is COMPLETED', () => {
    const res = validateOrderTransition({
      currentStatus: OrderStatus.PENDING,
      targetStatus: OrderStatus.CONFIRMED,
      paymentMethod: PaymentMethod.TELEBIRR,
      currentPaymentStatus: PaymentStatus.COMPLETED,
    });
    expect(res.nextOrderStatus).toBe(OrderStatus.CONFIRMED);
    expect(res.nextPaymentStatus).toBe(PaymentStatus.COMPLETED);
  });

  it('triggers FULFILL stock action when transitioning PROCESSING -> SHIPPED', () => {
    const res = validateOrderTransition({
      currentStatus: OrderStatus.PROCESSING,
      targetStatus: OrderStatus.SHIPPED,
      paymentMethod: PaymentMethod.COD,
      currentPaymentStatus: PaymentStatus.PENDING,
    });
    expect(res.stockAction).toBe('FULFILL');
  });

  it('automatically marks COD payment COMPLETED on DELIVERED', () => {
    const res = validateOrderTransition({
      currentStatus: OrderStatus.SHIPPED,
      targetStatus: OrderStatus.DELIVERED,
      paymentMethod: PaymentMethod.COD,
      currentPaymentStatus: PaymentStatus.PENDING,
    });
    expect(res.nextOrderStatus).toBe(OrderStatus.DELIVERED);
    expect(res.nextPaymentStatus).toBe(PaymentStatus.COMPLETED);
  });

  it('triggers RELEASE stock action when cancelling PENDING order', () => {
    const res = validateOrderTransition({
      currentStatus: OrderStatus.PENDING,
      targetStatus: OrderStatus.CANCELLED,
      paymentMethod: PaymentMethod.CBE_BIRR,
      currentPaymentStatus: PaymentStatus.PENDING,
    });
    expect(res.stockAction).toBe('RELEASE');
  });

  it('rejects transitioning DELIVERED -> REFUNDED unless payment is REFUNDED', () => {
    expect(() =>
      validateOrderTransition({
        currentStatus: OrderStatus.DELIVERED,
        targetStatus: OrderStatus.REFUNDED,
        paymentMethod: PaymentMethod.TELEBIRR,
        currentPaymentStatus: PaymentStatus.COMPLETED,
      }),
    ).toThrow(ConflictException);
  });

  it('rejects invalid state jumps like PENDING -> DELIVERED', () => {
    expect(() =>
      validateOrderTransition({
        currentStatus: OrderStatus.PENDING,
        targetStatus: OrderStatus.DELIVERED,
        paymentMethod: PaymentMethod.COD,
        currentPaymentStatus: PaymentStatus.PENDING,
      }),
    ).toThrow(ConflictException);
  });
});
