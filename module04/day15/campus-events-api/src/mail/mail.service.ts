import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly fromAddress: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST');
    const port = Number(this.configService.get<string>('SMTP_PORT') ?? 587);
    const user = this.configService.get<string>('SMTP_USER');
    const pass = this.configService.get<string>('SMTP_PASS');

    this.fromAddress =
      this.configService.get<string>('SMTP_FROM') ??
      '"Campus Fair" <noreply@campusfair.edu>';

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: user && pass ? { user, pass } : undefined,
      });
    } else {
      this.logger.warn(
        'SMTP_HOST not configured; falling back to JSON transport',
      );
      this.transporter = nodemailer.createTransport({ jsonTransport: true });
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async sendEventUpdated(
    organizerEmail: string,
    eventTitle: string,
  ): Promise<void> {
    const safeTitle = this.escapeHtml(eventTitle);

    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to: organizerEmail,
        subject: `Campus Fair Event Updated: ${eventTitle}`,
        text: `An administrator updated your event "${eventTitle}".`,
        html: `<p>An administrator updated your event: <strong>${safeTitle}</strong>.</p>`,
      });
    } catch (error) {
      this.logger.error(
        `Failed to send event update email to ${organizerEmail}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
