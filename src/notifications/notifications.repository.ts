import { Injectable } from '@nestjs/common';
import { EmailKind, NotificationPref, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// A partial prefs write (PATCH, or {} to just provision defaults). Undefined
// fields are skipped by Prisma on update and fall back to schema defaults on
// create.
export interface NotificationPrefUpdate {
  reminderEnabled?: boolean;
  reminderHours?: number[];
  reminderCapPerDay?: number;
  weeklyEnabled?: boolean;
}

// The fields the reminder cron needs per candidate — flattened from the
// NotificationPref ⋈ User join so shouldSendReminder stays a pure function.
export interface ReminderCandidate {
  userId: string;
  email: string;
  timezone: string;
  lastActiveAt: Date | null;
  reminderEnabled: boolean;
  reminderHours: number[];
  reminderCapPerDay: number;
  unsubscribedAt: Date | null;
}

// The fields the weekly cron needs per candidate (includes the stable unsub
// token so the email can carry an unsubscribe link).
export interface WeeklyCandidate {
  userId: string;
  email: string;
  timezone: string;
  weeklyEnabled: boolean;
  unsubscribedAt: Date | null;
  unsubToken: string;
}

// The reminder-relevant state re-read immediately before reserving a slot, to
// narrow the candidate-scan → reservation race (a user who went active,
// unsubscribed, or disabled reminders in that window must not be nudged).
export interface ReminderState {
  reminderEnabled: boolean;
  unsubscribedAt: Date | null;
  lastActiveAt: Date | null;
}

// The weekly-relevant state for the same pre-reservation recheck.
export interface WeeklyState {
  weeklyEnabled: boolean;
  unsubscribedAt: Date | null;
}

// The only class touching Prisma for the notifications module (rules/00, D21).
// Queries only: prefs read/upsert, the cron candidate scans, and the D13
// reservation insert. Reads of User/Meal are module-scoped, not table-scoped.
@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserId(userId: string): Promise<NotificationPref | null> {
    return this.prisma.notificationPref.findUnique({ where: { userId } });
  }

  /**
   * Lazy create-or-update. On first touch the row is minted with the
   * caller-supplied stable `unsubToken` (computed by the service via
   * unsubTokenFor — the same formula auth uses at signup, so old email links keep
   * working, US-15). Otherwise the patch is applied; empty `data` is a no-op
   * read-through. This repository holds no business rule (D21).
   */
  upsert(
    userId: string,
    data: NotificationPrefUpdate,
    unsubToken: string,
  ): Promise<NotificationPref> {
    return this.prisma.notificationPref.upsert({
      where: { userId },
      update: data,
      create: {
        userId,
        unsubToken,
        ...data,
      },
    });
  }

  findByUnsubToken(unsubToken: string): Promise<NotificationPref | null> {
    return this.prisma.notificationPref.findUnique({ where: { unsubToken } });
  }

  /** Idempotent opt-out: stamp unsubscribedAt only if not already set (US-15). */
  async setUnsubscribed(userId: string, now: Date): Promise<void> {
    await this.prisma.notificationPref.updateMany({
      where: { userId, unsubscribedAt: null },
      data: { unsubscribedAt: now },
    });
  }

  /** Reminder cron scan: opted-in, not unsubscribed users + the fields the decision needs. */
  async findReminderCandidates(): Promise<ReminderCandidate[]> {
    const rows = await this.prisma.notificationPref.findMany({
      where: { reminderEnabled: true, unsubscribedAt: null },
      select: {
        reminderEnabled: true,
        reminderHours: true,
        reminderCapPerDay: true,
        unsubscribedAt: true,
        user: { select: { id: true, email: true, timezone: true, lastActiveAt: true } },
      },
    });
    return rows.map((row) => ({
      userId: row.user.id,
      email: row.user.email,
      timezone: row.user.timezone,
      lastActiveAt: row.user.lastActiveAt,
      reminderEnabled: row.reminderEnabled,
      reminderHours: row.reminderHours,
      reminderCapPerDay: row.reminderCapPerDay,
      unsubscribedAt: row.unsubscribedAt,
    }));
  }

  /** Weekly cron scan: weekly-opted-in, not unsubscribed users + their unsub token. */
  async findWeeklyCandidates(): Promise<WeeklyCandidate[]> {
    const rows = await this.prisma.notificationPref.findMany({
      where: { weeklyEnabled: true, unsubscribedAt: null },
      select: {
        weeklyEnabled: true,
        unsubscribedAt: true,
        unsubToken: true,
        user: { select: { id: true, email: true, timezone: true } },
      },
    });
    return rows.map((row) => ({
      userId: row.user.id,
      email: row.user.email,
      timezone: row.user.timezone,
      weeklyEnabled: row.weeklyEnabled,
      unsubscribedAt: row.unsubscribedAt,
      unsubToken: row.unsubToken,
    }));
  }

  /**
   * The reminder-relevant state as of NOW for one user — re-read immediately
   * before reserving a slot so the decision runs against fresh activity /
   * unsubscribe / enabled state, not the (possibly stale) candidate-scan
   * snapshot. Narrows the scan→reserve window; perfect atomicity with the SMTP
   * send is impossible. Null if the pref row is gone. Module-scoped read of User (D21).
   */
  async findReminderState(userId: string): Promise<ReminderState | null> {
    const row = await this.prisma.notificationPref.findUnique({
      where: { userId },
      select: {
        reminderEnabled: true,
        unsubscribedAt: true,
        user: { select: { lastActiveAt: true } },
      },
    });
    if (row === null) {
      return null;
    }
    return {
      reminderEnabled: row.reminderEnabled,
      unsubscribedAt: row.unsubscribedAt,
      lastActiveAt: row.user.lastActiveAt,
    };
  }

  /** Fresh weekly opt-in state for the same pre-reservation recheck (see findReminderState). */
  async findWeeklyState(userId: string): Promise<WeeklyState | null> {
    const row = await this.prisma.notificationPref.findUnique({
      where: { userId },
      select: { weeklyEnabled: true, unsubscribedAt: true },
    });
    if (row === null) {
      return null;
    }
    return { weeklyEnabled: row.weeklyEnabled, unsubscribedAt: row.unsubscribedAt };
  }

  /** The reminder slot hours already reserved today (feeds the cap + unsent-slot checks). */
  async reminderHoursSentToday(userId: string, localDate: string): Promise<number[]> {
    const rows = await this.prisma.sentEmail.findMany({
      where: { userId, kind: EmailKind.REMINDER, localDate },
      select: { localHour: true },
    });
    return rows.map((row) => row.localHour);
  }

  /** True if a WEEKLY email was already sent on or after `sinceLocalDate` (the 7-day dedup, §7). */
  async hasRecentWeekly(userId: string, sinceLocalDate: string): Promise<boolean> {
    const found = await this.prisma.sentEmail.findFirst({
      where: { userId, kind: EmailKind.WEEKLY, localDate: { gte: sinceLocalDate } },
      select: { id: true },
    });
    return found !== null;
  }

  /**
   * Reservation-then-send (D13): insert the SentEmail slot BEFORE any SMTP call.
   * The @@unique([userId, kind, localDate, localHour]) makes a concurrent or
   * restarted tick a no-op — a P2002 means the slot is already taken, so return
   * false and skip the send. A missed nudge beats a double one.
   */
  async reserveSlot(
    userId: string,
    kind: EmailKind,
    localDate: string,
    localHour: number,
  ): Promise<boolean> {
    try {
      await this.prisma.sentEmail.create({ data: { userId, kind, localDate, localHour } });
      return true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return false;
      }
      throw error;
    }
  }

  /**
   * Distinct local days with at least one live meal in [sinceLocalDate,
   * beforeLocalDate) — the weekly recap's "days logged" count. localDate is
   * zero-padded 'YYYY-MM-DD', so the string range works (rules/10 #1). Reads
   * Meal within the notifications module (module-scoped, D21).
   */
  async countDaysLogged(
    userId: string,
    sinceLocalDate: string,
    beforeLocalDate: string,
  ): Promise<number> {
    const grouped = await this.prisma.meal.groupBy({
      by: ['localDate'],
      where: {
        userId,
        deletedAt: null,
        localDate: { gte: sinceLocalDate, lt: beforeLocalDate },
      },
    });
    return grouped.length;
  }
}
