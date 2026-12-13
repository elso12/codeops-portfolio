import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ORDER_STATUS_CHANGED_EVENT,
  type OrderStatusChangedEvent,
} from '../common/events/domain-events';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from './notifications.service';

@Injectable()
export class NotificationsListener {
  private readonly logger = new Logger(NotificationsListener.name);

  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  @OnEvent(ORDER_STATUS_CHANGED_EVENT)
  async handleOrderStatusChanged(
    event: OrderStatusChangedEvent,
  ): Promise<void> {
    let recipient = event.recipientEmail;
    let userId = event.userId;

    if (!recipient) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: event.customerId },
        include: { user: { select: { id: true, email: true } } },
      });
      recipient = customer?.user.email;
      userId = customer?.user.id;
    }

    if (!recipient) {
      this.logger.warn(
        `Skipping email notification for order ${event.orderId}: no recipient email`,
      );
      return;
    }

    const birr = Math.floor(event.totalMinor / 100);
    const cents = String(event.totalMinor % 100).padStart(2, '0');
    const jobId = `order-status-${event.orderId}-${event.to}`;

    await this.notificationsService.queueEmail({
      userId,
      recipient,
      subject: `Sheger Order ${event.orderNumber}: ${event.to}`,
      body: `Your order ${event.orderNumber} status is now ${event.to}. Total: ${birr}.${cents} ETB (${event.paymentMethod}).`,
      jobId,
      requestId: event.requestId,
    });
  }
}
