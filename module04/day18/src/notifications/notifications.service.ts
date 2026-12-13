import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Notification, NotificationStatus } from '@prisma/client';
import { Queue } from 'bullmq';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  EMAIL_NOTIFICATIONS_QUEUE,
  EmailJobPayload,
} from './notifications.processor';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(EMAIL_NOTIFICATIONS_QUEUE)
    private readonly emailQueue: Queue<EmailJobPayload>,
  ) {}

  async queueEmail(params: {
    userId?: string;
    recipient: string;
    subject: string;
    body: string;
    jobId?: string;
    requestId?: string;
  }): Promise<Notification> {
    const reqTag = params.requestId ?? 'no-req-id';
    const record = await this.prisma.notification.create({
      data: {
        userId: params.userId ?? null,
        recipient: params.recipient,
        subject: params.subject,
        body: params.body,
        status: NotificationStatus.QUEUED,
      },
    });

    try {
      await this.emailQueue.add(
        'send-email',
        {
          notificationId: record.id,
          recipient: params.recipient,
          subject: params.subject,
          body: params.body,
          requestId: params.requestId,
        },
        {
          ...(params.jobId ? { jobId: params.jobId } : {}),
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 100,
        },
      );
      this.logger.log(
        `[${reqTag}] Queued email-notifications job ${record.id}`,
      );
    } catch (err) {
      this.logger.warn(
        `[${reqTag}] Failed to enqueue email ${record.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return record;
  }
}
