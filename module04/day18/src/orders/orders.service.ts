import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import {
  ORDER_STATUS_CHANGED_EVENT,
  type OrderStatusChangedEvent,
} from '../common/events/domain-events';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../common/services/audit.service';
import { IdempotencyService } from '../common/services/idempotency.service';
import { CustomersService } from '../customers/customers.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateOrderDto, TransitionOrderDto } from './dto/order.dto';
import { validateOrderTransition } from './order-state-machine';

export type OrderWithItems = Order & { items: OrderItem[] };

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly customersService: CustomersService,
    private readonly inventoryService: InventoryService,
    private readonly eventEmitter: EventEmitter2,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditService: AuditService,
  ) {}

  private generateOrderNumber(): string {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = randomUUID().slice(0, 6).toUpperCase();
    return `SHG-${datePart}-${suffix}`;
  }

  async checkout(params: {
    userId: string;
    userEmail: string;
    dto: CreateOrderDto;
    idempotencyKey: string | undefined;
    requestId?: string;
  }): Promise<OrderWithItems> {
    const { userId, userEmail, dto, idempotencyKey, requestId } = params;

    const result = await this.idempotencyService.execute<OrderWithItems>({
      key: idempotencyKey,
      userId,
      route: 'POST:/orders',
      payload: dto,
      statusCodeOnSuccess: 201,
      handler: async () => {
        const customer =
          await this.customersService.getCustomerByUserId(userId);
        const shippingFeeMinor =
          this.config.get<number>('DEFAULT_SHIPPING_FEE_MINOR') ?? 15000;
        const expiryMinutes =
          this.config.get<number>('UNPAID_ORDER_EXPIRY_MINUTES') ?? 30;

        const createdOrder = await this.prisma.$transaction(async (tx) => {
          // 404-not-403 address ownership check
          const address = await tx.address.findFirst({
            where: { id: dto.addressId, customerId: customer.id },
          });
          if (!address) {
            throw new NotFoundException('Delivery address not found');
          }

          const cart = await tx.cart.findUnique({
            where: { customerId: customer.id },
            include: {
              items: {
                include: { product: true },
                orderBy: { productId: 'asc' },
              },
            },
          });

          if (!cart || cart.items.length === 0) {
            throw new BadRequestException('Cannot checkout with an empty cart');
          }

          for (const item of cart.items) {
            if (!item.product.isActive) {
              throw new ConflictException(
                `Product "${item.product.name}" is no longer available`,
              );
            }
            if (item.unitPriceMinor !== item.product.priceMinor) {
              throw new ConflictException(
                `Price changed for "${item.product.name}" since added to cart; please review your cart`,
              );
            }
          }

          const orderId = randomUUID();
          await this.inventoryService.reserveStockTx(
            tx,
            cart.items.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
            })),
            orderId,
            userId,
          );

          const subtotalMinor = cart.items.reduce(
            (sum, item) => sum + item.unitPriceMinor * item.quantity,
            0,
          );
          const totalMinor = subtotalMinor + shippingFeeMinor;

          const expiresAt =
            dto.paymentMethod === PaymentMethod.COD
              ? null
              : new Date(Date.now() + expiryMinutes * 60 * 1000);

          const order = await tx.order.create({
            data: {
              id: orderId,
              orderNumber: this.generateOrderNumber(),
              customerId: customer.id,
              addressId: address.id,
              status: OrderStatus.PENDING,
              paymentMethod: dto.paymentMethod,
              paymentStatus: PaymentStatus.PENDING,
              subtotalMinor,
              shippingFeeMinor,
              totalMinor,
              notes: dto.notes ?? null,
              expiresAt,
              items: {
                create: cart.items.map((item) => ({
                  productId: item.productId,
                  productName: item.product.name,
                  sku: item.product.sku,
                  quantity: item.quantity,
                  unitPriceMinor: item.unitPriceMinor,
                  lineTotalMinor: item.unitPriceMinor * item.quantity,
                })),
              },
              payments: {
                create: {
                  method: dto.paymentMethod,
                  status: PaymentStatus.PENDING,
                  amountMinor: totalMinor,
                },
              },
            },
            include: { items: true },
          });

          await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

          await this.auditService.log(
            {
              actorUserId: userId,
              action: 'ORDER_CREATED',
              entityType: 'Order',
              entityId: order.id,
              metadata: {
                orderNumber: order.orderNumber,
                totalMinor: order.totalMinor,
                paymentMethod: order.paymentMethod,
              },
              requestId,
            },
            tx,
          );

          return order;
        });

        const event: OrderStatusChangedEvent = {
          orderId: createdOrder.id,
          orderNumber: createdOrder.orderNumber,
          from: null,
          to: createdOrder.status,
          customerId: createdOrder.customerId,
          userId,
          recipientEmail: userEmail,
          totalMinor: createdOrder.totalMinor,
          paymentMethod: createdOrder.paymentMethod,
          requestId,
        };
        this.logger.log(
          `[${requestId ?? 'no-req-id'}] Emitted order.status.changed (${createdOrder.orderNumber}: null -> ${createdOrder.status})`,
        );
        this.eventEmitter.emit(ORDER_STATUS_CHANGED_EVENT, event);

        return createdOrder;
      },
    });

    return result.body;
  }

  async listMyOrders(userId: string): Promise<OrderWithItems[]> {
    const customer = await this.customersService.getCustomerByUserId(userId);
    return this.prisma.order.findMany({
      where: { customerId: customer.id },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getMyOrderById(
    userId: string,
    orderId: string,
  ): Promise<OrderWithItems> {
    const customer = await this.customersService.getCustomerByUserId(userId);
    // 404-not-403 ownership check
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: customer.id },
      include: { items: true },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  async cancelMyOrder(
    userId: string,
    orderId: string,
    requestId?: string,
  ): Promise<OrderWithItems> {
    const customer = await this.customersService.getCustomerByUserId(userId);
    const owned = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: customer.id },
    });
    if (!owned) {
      throw new NotFoundException('Order not found');
    }
    if (owned.status !== OrderStatus.PENDING) {
      throw new ConflictException(
        'Customers can only cancel orders in PENDING status',
      );
    }

    return this.transitionOrder({
      orderId,
      dto: { status: OrderStatus.CANCELLED, reason: 'Cancelled by customer' },
      actorUserId: userId,
      requestId,
    });
  }

  async transitionOrder(params: {
    orderId: string;
    dto: TransitionOrderDto;
    actorUserId?: string;
    requestId?: string;
  }): Promise<OrderWithItems> {
    const { orderId, dto, actorUserId, requestId } = params;

    const { previousStatus, updated } = await this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { items: true },
        });
        if (!order) {
          throw new NotFoundException('Order not found');
        }

        const transition = validateOrderTransition({
          currentStatus: order.status,
          targetStatus: dto.status,
          paymentMethod: order.paymentMethod,
          currentPaymentStatus: order.paymentStatus,
        });

        const stockItems = order.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
        }));

        if (transition.stockAction === 'FULFILL') {
          await this.inventoryService.fulfillStockTx(
            tx,
            stockItems,
            order.id,
            actorUserId,
          );
        } else if (transition.stockAction === 'RELEASE') {
          await this.inventoryService.releaseStockTx(
            tx,
            stockItems,
            order.id,
            actorUserId,
            dto.reason ?? 'Order cancelled',
          );
        }

        if (
          order.paymentMethod === PaymentMethod.COD &&
          transition.nextOrderStatus === OrderStatus.DELIVERED &&
          transition.nextPaymentStatus === PaymentStatus.COMPLETED
        ) {
          await tx.payment.updateMany({
            where: {
              orderId: order.id,
              method: PaymentMethod.COD,
              status: PaymentStatus.PENDING,
            },
            data: {
              status: PaymentStatus.COMPLETED,
              verifiedByUserId: actorUserId ?? null,
              verifiedAt: new Date(),
            },
          });
        }

        const updatedOrder = await tx.order.update({
          where: { id: order.id },
          data: {
            status: transition.nextOrderStatus,
            paymentStatus: transition.nextPaymentStatus,
          },
          include: { items: true },
        });

        await this.auditService.log(
          {
            actorUserId,
            action: 'ORDER_STATUS_TRANSITIONED',
            entityType: 'Order',
            entityId: order.id,
            metadata: {
              fromStatus: order.status,
              toStatus: transition.nextOrderStatus,
              paymentStatus: transition.nextPaymentStatus,
              reason: dto.reason,
            },
            requestId,
          },
          tx,
        );

        return { previousStatus: order.status, updated: updatedOrder };
      },
    );

    const event: OrderStatusChangedEvent = {
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      from: previousStatus,
      to: updated.status,
      customerId: updated.customerId,
      totalMinor: updated.totalMinor,
      paymentMethod: updated.paymentMethod,
      requestId,
    };
    this.logger.log(
      `[${requestId ?? 'no-req-id'}] Emitted order.status.changed (${updated.orderNumber}: ${previousStatus} -> ${updated.status})`,
    );
    this.eventEmitter.emit(ORDER_STATUS_CHANGED_EVENT, event);

    return updated;
  }

  async expireUnpaidOrders(): Promise<number> {
    const expired = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PENDING,
        paymentMethod: { not: PaymentMethod.COD },
        expiresAt: { lt: new Date() },
      },
      select: { id: true, orderNumber: true },
    });

    let count = 0;
    for (const order of expired) {
      try {
        await this.transitionOrder({
          orderId: order.id,
          dto: {
            status: OrderStatus.CANCELLED,
            reason: 'Unpaid order expired',
          },
        });
        count += 1;
      } catch (err) {
        this.logger.warn(
          `Failed to expire order ${order.orderNumber}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (count > 0) {
      this.logger.log(`Expired ${count} unpaid order(s)`);
    }
    return count;
  }
}
