import { WeeklySummary } from '../../src/mail/templates/weekly.template';

// An in-memory MailService fake for e2e use (rules/40), mirroring FakeLlmClient's
// style. It implements MailService's exact public API (sendMagicLink /
// sendReminder / sendWeekly) and records every call in `sent` for assertions —
// the deep link (magic-link / reminder) or the summary + unsubscribe URL (weekly).
// Nothing is actually delivered; the `to` + link are captured so a test can pull
// the raw token out of the URL and drive the /auth/callback flow.
export interface SentMagicLink {
  kind: 'magic-link';
  to: string;
  link: string;
}

export interface SentReminder {
  kind: 'reminder';
  to: string;
  link: string;
}

export interface SentWeekly {
  kind: 'weekly';
  to: string;
  summary: WeeklySummary;
  unsubscribeUrl: string;
}

export type SentEmail = SentMagicLink | SentReminder | SentWeekly;

export class FakeMailService {
  public readonly sent: SentEmail[] = [];

  sendMagicLink(to: string, linkUrl: string): Promise<void> {
    this.sent.push({ kind: 'magic-link', to, link: linkUrl });
    return Promise.resolve();
  }

  sendReminder(to: string, linkUrl: string): Promise<void> {
    this.sent.push({ kind: 'reminder', to, link: linkUrl });
    return Promise.resolve();
  }

  sendWeekly(to: string, summary: WeeklySummary, unsubscribeUrl: string): Promise<void> {
    this.sent.push({ kind: 'weekly', to, summary, unsubscribeUrl });
    return Promise.resolve();
  }

  /** Every magic-link email captured, oldest first. */
  magicLinks(): SentMagicLink[] {
    return this.sent.filter((mail): mail is SentMagicLink => mail.kind === 'magic-link');
  }

  /** Every reminder (AUTO_LOGIN nudge) email captured, oldest first. */
  reminders(): SentReminder[] {
    return this.sent.filter((mail): mail is SentReminder => mail.kind === 'reminder');
  }

  /** Every weekly recap email captured, oldest first. */
  weeklies(): SentWeekly[] {
    return this.sent.filter((mail): mail is SentWeekly => mail.kind === 'weekly');
  }
}
