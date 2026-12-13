import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NotificationsListener } from './notifications.listener';
import {
  EMAIL_NOTIFICATIONS_QUEUE,
  NotificationsProcessor,
} from './notifications.processor';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [
    BullModule.registerQueue({
      name: EMAIL_NOTIFICATIONS_QUEUE,
    }),
  ],
  providers: [
    NotificationsProcessor,
    NotificationsService,
    NotificationsListener,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
