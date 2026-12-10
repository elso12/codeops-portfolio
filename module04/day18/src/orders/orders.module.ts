import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  ORDER_EXPIRY_QUEUE,
  OrdersExpiryProcessor,
} from './orders-expiry.processor';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: ORDER_EXPIRY_QUEUE }),
    CustomersModule,
    InventoryModule,
    NotificationsModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService, OrdersExpiryProcessor],
  exports: [OrdersService],
})
export class OrdersModule {}
