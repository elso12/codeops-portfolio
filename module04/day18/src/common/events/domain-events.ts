import { OrderStatus, PaymentMethod } from '@prisma/client';

export const ORDER_STATUS_CHANGED_EVENT = 'order.status.changed';
export const PRODUCT_UPDATED_EVENT = 'product.updated';

export interface OrderStatusChangedEvent {
  orderId: string;
  orderNumber: string;
  from: OrderStatus | null;
  to: OrderStatus;
  customerId: string;
  userId?: string;
  recipientEmail?: string;
  totalMinor: number;
  paymentMethod: PaymentMethod;
  requestId?: string;
}

export interface ProductUpdatedEvent {
  productId: string;
  sku: string;
  priceMinor: number;
  isActive: boolean;
}
