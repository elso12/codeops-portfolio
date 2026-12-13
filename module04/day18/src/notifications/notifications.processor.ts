import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationStatus } from '@prisma/client';
import { Job } from 'bullmq';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../common/prisma/prisma.service';

export const EMAIL_NOTIFICATIONS_QUEUE = 'email-notifications';

export interface EmailJobPayload {
  notificationId: string;
  recipient: string;
  subject: string;
  body: string;
  requestId?: string;
}

@Processor(EMAIL_NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);
  private readonly transporter: nodemailer.Transporter;
  private readonly fromAddress: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    super();
    this.fromAddress = config.get<string>('SMTP_FROM') ?? 'noreply@sheger.et';
    const user = config.get<string>('SMTP_USER');
    const pass = config.get<string>('SMTP_PASS');

    this.transporter = nodemailer.createTransport({
      host: config.get<string>('SMTP_HOST') ?? 'localhost',
      port: config.get<number>('SMTP_PORT') ?? 1025,
      secure: config.get<boolean>('SMTP_SECURE') ?? false,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });
  }

  async process(job: Job<EmailJobPayload>): Promise<void> {
    const { notificationId, recipient, subject, body, requestId } = job.data;
    const reqTag = requestId ?? 'no-req-id';
    this.logger.log(
      `[${reqTag}] Processing email notification job ${notificationId}`,
    );
    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to: recipient,
        subject,
        text: body,
      });

      await this.prisma.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.SENT,
          sentAt: new Date(),
        },
      });
      this.logger.log(
        `[${reqTag}] Completed email notification ${notificationId}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.FAILED,
          error: message,
        },
      });
      this.logger.warn(
        `[${reqTag}] Email notification ${notificationId} failed: ${message}`,
      );
      throw error;
    }
  }
}
