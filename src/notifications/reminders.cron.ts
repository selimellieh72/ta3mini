import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EmailKind } from '@prisma/client';
import { MagicLinkService } from '../auth/magic-link.service';
import { localDate } from '../common/utils/local-day';
import { MailService } from '../mail/mail.service';
import { NotificationsRepository, ReminderCandidate } from './notifications.repository';
import { shouldSendReminder } from './notifications.service';

// Daily reminder nudges (US-14, §7). Thin trigger: the decision lives in the
// pure shouldSendReminder; the send follows a STRICT order — reserve the slot
// FIRST (D13), then mint the AUTO_LOGIN deep link, then hit SMTP — so a crash or
// an overlapping tick can never double-nudge.
@Injectable()
export class RemindersCron {
  private readonly logger = new Logger(RemindersCron.name);

  constructor(
    private readonly repo: NotificationsRepository,
    private readonly magicLink: MagicLinkService,
    private readonly mail: MailService,
  ) {}

  @Cron('*/15 * * * *')
  run(): Promise<void> {
    return this.dispatch(new Date());
  }

  /** Scan candidates and fire any due reminders. Testable with a fixed clock. */
  async dispatch(now: Date): Promise<void> {
    const candidates = await this.repo.findReminderCandidates();
    for (const candidate of candidates) {
      try {
        await this.processCandidate(candidate, now);
      } catch (error) {
        // One user's failure must not abort the scan.
        this.logger.error(
          `Reminder dispatch failed for ${candidate.userId}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async processCandidate(candidate: ReminderCandidate, now: Date): Promise<void> {
    const today = localDate(candidate.timezone, now);
    const sentHoursToday = await this.repo.reminderHoursSentToday(candidate.userId, today);
    const decision = shouldSendReminder(
      {
        reminderEnabled: candidate.reminderEnabled,
        unsubscribedAt: candidate.unsubscribedAt,
        reminderHours: candidate.reminderHours,
        reminderCapPerDay: candidate.reminderCapPerDay,
        timezone: candidate.timezone,
        lastActiveAt: candidate.lastActiveAt,
        sentHoursToday,
      },
      now,
    );
    if (!decision.send) {
      return;
    }

    // Narrow the scan→reserve window (F4): the decision above ran on the
    // candidate-scan snapshot. Re-read the user's CURRENT activity / unsubscribe
    // / enabled state and re-run the pure decision — a user who became active (or
    // unsubscribed, or disabled reminders) since the scan must not be nudged.
    // Perfect atomicity with SMTP is impossible; this shrinks the race window.
    const fresh = await this.repo.findReminderState(candidate.userId);
    if (fresh === null) {
      return;
    }
    const recheck = shouldSendReminder(
      {
        reminderEnabled: fresh.reminderEnabled,
        unsubscribedAt: fresh.unsubscribedAt,
        reminderHours: candidate.reminderHours,
        reminderCapPerDay: candidate.reminderCapPerDay,
        timezone: candidate.timezone,
        lastActiveAt: fresh.lastActiveAt,
        sentHoursToday,
      },
      now,
    );
    if (!recheck.send) {
      return;
    }

    // Reservation FIRST (D13). A lost race (P2002 → false) simply skips.
    const reserved = await this.repo.reserveSlot(
      candidate.userId,
      EmailKind.REMINDER,
      today,
      recheck.slotHour,
    );
    if (!reserved) {
      return;
    }

    // Then mint the AUTO_LOGIN deep link and send. A send failure after the
    // reservation is a skipped slot — a missed nudge beats a double one (D13).
    // The magic-link issuance is audited via MagicLinkToken, never SentEmail.
    const link = await this.magicLink.mintAutoLoginLink(candidate.email);
    try {
      await this.mail.sendReminder(candidate.email, link);
    } catch (error) {
      this.logger.warn(
        `Reminder send failed for ${candidate.userId} after reservation; slot skipped: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
