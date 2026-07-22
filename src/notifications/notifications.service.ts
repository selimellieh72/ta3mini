import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationPref } from '@prisma/client';
import { unsubTokenFor } from '../common/utils/hash';
import { dayWindowUtc, localDate, localHour } from '../common/utils/local-day';
import { AppConfigService } from '../config/config.module';
import { UpdateNotificationPrefsDto } from './dto/notification-prefs.dto';
import { NotificationsRepository } from './notifications.repository';

// Everything shouldSendReminder needs to decide one user's slot, with no I/O so
// it is unit-tested against a fixed clock (§9). `sentHoursToday` are the reminder
// slot hours already reserved today (drives both the cap and the unsent check).
export interface ReminderContext {
  reminderEnabled: boolean;
  unsubscribedAt: Date | null;
  reminderHours: number[];
  reminderCapPerDay: number;
  timezone: string;
  lastActiveAt: Date | null;
  sentHoursToday: number[];
}

export type ReminderDecision = { send: false } | { send: true; slotHour: number };

/**
 * PURE decision for a single reminder slot (US-14, §7 steps 1-4):
 * 1. enabled and not unsubscribed;
 * 2. the user is not active today — a lastActiveAt inside today's local-day
 *    window cancels the rest of the day's nudges (D5);
 * 3. today's reserved count is below the cap;
 * 4. a configured hour has been reached in the user's local day and is still
 *    unsent today — the earliest such hour fires (chronological catch-up).
 * Returns whether a slot fires and which local hour. No side effects.
 */
export function shouldSendReminder(ctx: ReminderContext, now: Date): ReminderDecision {
  if (!ctx.reminderEnabled || ctx.unsubscribedAt !== null) {
    return { send: false };
  }

  const today = localDate(ctx.timezone, now);
  if (ctx.lastActiveAt !== null) {
    const { start, end } = dayWindowUtc(ctx.timezone, today);
    if (ctx.lastActiveAt >= start && ctx.lastActiveAt < end) {
      return { send: false };
    }
  }

  if (ctx.sentHoursToday.length >= ctx.reminderCapPerDay) {
    return { send: false };
  }

  const nowHour = localHour(ctx.timezone, now);
  const alreadySent = new Set(ctx.sentHoursToday);
  const [slotHour] = ctx.reminderHours
    .filter((hour) => hour <= nowHour && !alreadySent.has(hour))
    .sort((a, b) => a - b);
  if (slotHour === undefined) {
    return { send: false };
  }
  return { send: true, slotHour };
}

// Prefs read/update (lazy defaults) + idempotent unsubscribe (rules/00). Holds
// no raw Prisma calls; the reminder/weekly crons live in their own files and
// consume shouldSendReminder above.
@Injectable()
export class NotificationsService {
  constructor(
    private readonly repo: NotificationsRepository,
    private readonly config: AppConfigService,
  ) {}

  /** GET /notifications/prefs — current settings, provisioning defaults on first read. */
  async getPrefs(userId: string): Promise<NotificationPref> {
    const existing = await this.repo.findByUserId(userId);
    return existing ?? this.repo.upsert(userId, {}, this.buildUnsubToken(userId));
  }

  /** PATCH /notifications/prefs — apply a partial update, provisioning defaults if absent. */
  updatePrefs(userId: string, dto: UpdateNotificationPrefsDto): Promise<NotificationPref> {
    return this.repo.upsert(userId, dto, this.buildUnsubToken(userId));
  }

  // The stable unsub token handed to the repo's lazy-create as plain data. Same
  // formula auth uses at signup (unsubTokenFor), so old email links keep working.
  private buildUnsubToken(userId: string): string {
    return unsubTokenFor(userId, this.config.get('JWT_SECRET'));
  }

  /**
   * GET /notifications/unsubscribe — persist opt-out for a stable HMAC token
   * (US-15). Idempotent: a second click is a no-op. An unknown token is a 404
   * not_found — we do not confirm existence (rules/20).
   */
  async unsubscribe(token: string): Promise<void> {
    const pref = await this.repo.findByUnsubToken(token);
    if (pref === null) {
      throw new NotFoundException({ error: 'not_found' });
    }
    if (pref.unsubscribedAt === null) {
      await this.repo.setUnsubscribed(pref.userId, new Date());
    }
  }
}
