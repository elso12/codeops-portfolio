import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

describe('MailService', () => {
  let sendMailMock: jest.Mock;
  let mailService: MailService;

  const mockConfig = {
    get: jest.fn((key: string) => {
      if (key === 'SMTP_FROM') return '"Campus Fair" <noreply@campusfair.edu>';
      return undefined;
    }),
  } as unknown as ConfigService;

  beforeEach(() => {
    sendMailMock = jest.fn().mockResolvedValue({ messageId: 'msg-1' });
    (nodemailer.createTransport as jest.Mock).mockReturnValue({
      sendMail: sendMailMock,
    });
    mailService = new MailService(mockConfig);
  });

  it('escapes HTML special characters in eventTitle', async () => {
    await mailService.sendEventUpdated(
      'org10@campusfair.edu',
      `<script>alert("XSS'&")</script>`,
    );

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mailOptions = sendMailMock.mock.calls[0][0];
    expect(mailOptions.to).toBe('org10@campusfair.edu');
    expect(mailOptions.html).toContain(
      '&lt;script&gt;alert(&quot;XSS&#39;&amp;&quot;)&lt;/script&gt;',
    );
    expect(mailOptions.html).not.toContain('<script>');
  });

  it('swallows SMTP errors without throwing', async () => {
    sendMailMock.mockRejectedValueOnce(new Error('SMTP connection refused'));

    await expect(
      mailService.sendEventUpdated('org10@campusfair.edu', 'Robotics Showcase'),
    ).resolves.toBeUndefined();
  });
});
