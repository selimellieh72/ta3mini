import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Day, Prisma } from '@prisma/client';
import { localDate } from '../common/utils/local-day';
import { Budget, computeBudget } from '../common/utils/mifflin';
import { TxClient } from '../prisma/unit-of-work';
import { DaysRepository } from './days.repository';

// Lazy Day snapshots (D4): the budget that APPLIED on a local day, frozen once
// the day exists. No midnight cron — a new day's row is minted on first
// read/write. Holds no raw Prisma calls (rules/00); the repository owns queries.
@Injectable()
export class DaysService {
  constructor(private readonly repo: DaysRepository) {}

  /**
   * Today's Day snapshot: return the existing row, or lazily create it from the
   * current Profile's budget. Throws 409 `not_onboarded` when no Profile exists.
   * Accepts an optional `tx` so callers (Phase 3 meal write) can run it inside
   * their transaction.
   */
  async ensureDay(userId: string, timezone: string, tx?: TxClient): Promise<Day> {
    const date = localDate(timezone, new Date());
    const existing = await this.repo.findDay(userId, date, tx);
    if (existing) {
      return existing;
    }
    const budget = await this.budgetForUser(userId, tx);
    return this.createRaceSafe(userId, date, budget, tx);
  }

  /**
   * ensureDay for a caller that only holds a userId (meals write, GET /home):
   * resolve the user's timezone, then snapshot/return today's Day plus the
   * resolved timezone (callers need it for local-hour math). Runs inside the
   * caller's `tx` when given. 404 `user_not_found` if the user vanished.
   */
  async ensureDayForUser(userId: string, tx?: TxClient): Promise<{ day: Day; timezone: string }> {
    const timezone = await this.repo.getUserTimezone(userId, tx);
    if (timezone === null) {
      throw new NotFoundException({ error: 'user_not_found' });
    }
    const day = await this.ensureDay(userId, timezone, tx);
    return { day, timezone };
  }

  /** Read a specific local day's frozen snapshot (e.g. for a meal-write ring). */
  findDay(userId: string, date: string, tx?: TxClient): Promise<Day | null> {
    return this.repo.findDay(userId, date, tx);
  }

  /**
   * US-04 PATCH path: recompute today's budget from the (just-updated) Profile
   * and write it onto today's Day only. Past days stay immutable (rules/10 #2);
   * future days don't exist yet (snapshots are lazy). Today's row is created if
   * it doesn't exist yet, else its budget columns are overwritten.
   */
  async recomputeToday(userId: string, timezone: string, tx?: TxClient): Promise<Day> {
    const date = localDate(timezone, new Date());
    const budget = await this.budgetForUser(userId, tx);
    const existing = await this.repo.findDay(userId, date, tx);
    if (existing) {
      return this.repo.updateDayBudget(existing.id, budget, tx);
    }
    return this.createRaceSafe(userId, date, budget, tx);
  }

  private async budgetForUser(userId: string, tx?: TxClient): Promise<Budget> {
    const profile = await this.repo.findProfileForUser(userId, tx);
    if (!profile) {
      throw new ConflictException({ error: 'not_onboarded' });
    }
    return computeBudget({
      age: profile.age,
      sex: profile.sex,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      activity: profile.activity,
      goalPace: profile.goalPace,
    });
  }

  /**
   * Create today's Day, tolerating a concurrent first-write of the same day:
   * two requests can race the (userId, localDate) unique key, and the loser
   * (P2002) simply re-fetches the winner's row.
   */
  private async createRaceSafe(
    userId: string,
    date: string,
    budget: Budget,
    tx?: TxClient,
  ): Promise<Day> {
    try {
      return await this.repo.createDay({ userId, localDate: date, ...budget }, tx);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const raced = await this.repo.findDay(userId, date, tx);
        if (raced) {
          return raced;
        }
      }
      throw error;
    }
  }
}
