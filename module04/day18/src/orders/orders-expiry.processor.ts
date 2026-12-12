import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { OrdersService } from './orders.service';

export const ORDER_EXPIRY_QUEUE = 'order-expiry';

@Processor(ORDER_EXPIRY_QUEUE)
export class OrdersExpiryProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(OrdersExpiryProcessor.name);

  constructor(
    private readonly ordersService: OrdersService,
    private readonly config: ConfigService,
    @InjectQueue(ORDER_EXPIRY_QUEUE) private readonly expiryQueue: Queue,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    if (this.config.get<boolean>('SKIP_QUEUE_SCHEDULES')) {
      return;
    }
    try {
      await this.expiryQueue.upsertJobScheduler(
        'expire-unpaid-orders-schedule',
        { pattern: '*/5 * * * *' },
        { name: 'expire-unpaid-orders' },
      );
      this.logger.log('Scheduled unpaid-order expiry job (every 5 minutes)');
    } catch (err) {
      this.logger.warn(
        `Could not schedule unpaid-order expiry job: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async process(): Promise<void> {
    await this.ordersService.expireUnpaidOrders();
  }
}
