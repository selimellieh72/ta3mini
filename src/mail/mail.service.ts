import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { AppConfigService } from '../config/config.module';
import { EmailContent } from './templates/email-content';
import { magicLinkEmail } from './templates/magic-link.template';
import { reminderEmail } from './templates/reminder.template';
import { weeklyEmail, WeeklySummary } from './templates/weekly.template';

// ★ SEAM 2 — the sole owner of Nodemailer (rules/00). Zero business logic:
// callers (auth, notifications) decide when to send; this only renders + ships.
// Send errors propagate to the caller, which decides how to handle them (the
// magic-link request swallows+logs them; the crons treat a failed slot as
// skipped, D13).
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(private readonly config: AppConfigService) {
    const port = this.config.get('SMTP_PORT');
    const user = this.config.get('SMTP_USER');
    const pass = this.config.get('SMTP_PASS');
    this.transporter = createTransport({
      host: this.config.get('SMTP_HOST'),
      port,
      secure: port === 465,
      // No-auth relays (the dev Mailpit sink) supply no credentials — omit `auth`
      // entirely so Nodemailer skips the AUTH handshake. Both are validated as
      // optional-with-empty-default in env.schema.ts.
      auth: user !== undefined && pass !== undefined ? { user, pass } : undefined,
    });
    this.from = this.config.get('SMTP_FROM');
  }

  /** US-01/02 sign-in link. */
  async sendMagicLink(email: string, linkUrl: string): Promise<void> {
    await this.send(email, magicLinkEmail(linkUrl));
  }

  /** US-14 daily nudge (AUTO_LOGIN deep link). */
  async sendReminder(email: string, linkUrl: string): Promise<void> {
    await this.send(email, reminderEmail(linkUrl));
  }

  /** US-15 weekly recap. */
  async sendWeekly(email: string, summary: WeeklySummary, unsubscribeUrl: string): Promise<void> {
    await this.send(email, weeklyEmail(summary, unsubscribeUrl));
  }

  private async send(to: string, content: EmailContent): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
    this.logger.debug(`Sent "${content.subject}" to ${to}`);
  }
}
