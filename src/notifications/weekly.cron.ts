import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EmailKind } from '@prisma/client';
import { localDate, localDateDaysAgo, localHour, localWeekday } from '../common/utils/local-day';
import { AppConfigService } from '../config/config.module';
import { MailService } from '../mail/mail.service';
import { WeeklySummary } from '../mail/templates/weekly.template';
import { NotificationsRepository, WeeklyCandidate } from './notifications.repository';

const MONDAY = 1; // Luxon ISO weekday (1 = Monday)
const WEEKLY_HOUR = 9; // local send hour, also the SentEmail.localHour slot (§7)
// "no WEEKLY in the last 7 local days": a 6-day lookback matches yesterday..today
// while excluding exactly 7-days-ago (last Monday), so this Monday still fires.
const DEDUP_LOOKBACK_DAYS = 6;
// Recap covers the previous 7 local days [today-7, today).
const SUMMARY_LOOKBACK_DAYS = 7;

// Weekly recap email (US-15, §7). Fires per user once their local time crosses
// Monday 09:00, at most one per week. Reservation-first (D13) with localHour = 9.
@Injectable()
export class WeeklyCron {
  private readonly logger = new Logger(WeeklyCron.name);

  constructor(
    private readonly repo: NotificationsRepository,
    private readonly mail: MailService,
    private readonly config: AppConfigService,
  ) {}

  @Cron('0 * * * *')
  run(): Promise<void> {
    return this.dispatch(new Date());
  }

  /** Scan weekly-opted-in users and send Monday recaps. Testable with a fixed clock. */
  async dispatch(now: Date): Promise<void> {
    const candidates = await this.repo.findWeeklyCandidates();
    for (const candidate of candidates) {
      try {
        await this.processCandidate(candidate, now);
      } catch (error) {
        // One user's failure must not abort the scan.
        this.logger.error(
          `Weekly dispatch failed for ${candidate.userId}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async processCandidate(candidate: WeeklyCandidate, now: Date): Promise<void> {
    if (!candidate.weeklyEnabled || candidate.unsubscribedAt !== null) {
      return;
    }
    // Fire only once the user's local time has crossed Monday 09:00.
    if (
      localWeekday(candidate.timezone, now) !== MONDAY ||
      localHour(candidate.timezone, now) < WEEKLY_HOUR
    ) {
      return;
    }
    const dedupSince = localDateDaysAgo(candidate.timezone, now, DEDUP_LOOKBACK_DAYS);
    if (await this.repo.hasRecentWeekly(candidate.userId, dedupSince)) {
      return;
    }

    // Narrow the scan→reserve window (F4): the weeklyEnabled / unsubscribedAt
    // gate above ran on the candidate-scan snapshot. Re-read the CURRENT opt-in
    // state — a user who unsubscribed or disabled the weekly recap since the scan
    // must not get it. Perfect atomicity with SMTP is impossible; this shrinks
    // the race window.
    const fresh = await this.repo.findWeeklyState(candidate.userId);
    if (fresh === null || !fresh.weeklyEnabled || fresh.unsubscribedAt !== null) {
      return;
    }

    // Reservation FIRST (D13), slot hour 9. A lost race skips.
    const today = localDate(candidate.timezone, now);
    const reserved = await this.repo.reserveSlot(
      candidate.userId,
      EmailKind.WEEKLY,
      today,
      WEEKLY_HOUR,
    );
    if (!reserved) {
      return;
    }

    const summary = await this.buildSummary(candidate, now, today);
    const unsubscribeUrl = `${this.config.get('APP_URL')}/notifications/unsubscribe?token=${candidate.unsubToken}`;
    try {
      await this.mail.sendWeekly(candidate.email, summary, unsubscribeUrl);
    } catch (error) {
      this.logger.warn(
        `Weekly send failed for ${candidate.userId} after reservation; skipped: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async buildSummary(
    candidate: WeeklyCandidate,
    now: Date,
    today: string,
  ): Promise<WeeklySummary> {
    const since = localDateDaysAgo(candidate.timezone, now, SUMMARY_LOOKBACK_DAYS);
    const daysLogged = await this.repo.countDaysLogged(candidate.userId, since, today);
    return { daysLogged, highlight: weeklyHighlight(daysLogged) };
  }
}

// One positive highlight — Ta3mini is guilt-free, so even a light week gets an
// encouraging line rather than a scolding (US-15).
export function weeklyHighlight(daysLogged: number): string {
  if (daysLogged >= 5) {
    return `Amazing consistency — you logged on ${daysLogged} days. Keep the streak going!`;
  }
  if (daysLogged > 0) {
    const label = daysLogged === 1 ? 'day' : 'days';
    return `Nice work logging on ${daysLogged} ${label} — every meal counts.`;
  }
  return 'A fresh week starts today — log your first meal whenever you are ready.';
}
