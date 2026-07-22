import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Day } from '@prisma/client';
import { localDate } from '../common/utils/local-day';
import { Budget, computeBudget } from '../common/utils/mifflin';
import { TxClient } from '../prisma/unit-of-work';
import { DaysRepository } from './days.repository';
import { DayMealDto, DaysHistoryResponseDto } from './dto/days-history-response.dto';
import { QueryDaysDto } from './dto/query-days.dto';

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
   * GET /days history (US-12): a newest-first page of past Day snapshots, each
   * carrying its frozen budget (immutable, rules/10 #2) plus consumed totals
   * aggregated from that day's live meals (one groupBy, not N+1). `nextBefore`
   * is the last item's localDate when the page is full (more may exist), null
   * when the page is short (this is the last page).
   */
  async getHistory(userId: string, query: QueryDaysDto): Promise<DaysHistoryResponseDto> {
    const limit = query.limit;
    const days = await this.repo.listHistory(userId, query.before, limit);
    const localDates = days.map((day) => day.localDate);
    const totals = await this.repo.sumMealsByLocalDate(userId, localDates);
    const meals = await this.repo.listMealsByLocalDate(userId, localDates);
    const totalsByDate = new Map(totals.map((total) => [total.localDate, total]));

    // Group the page's meals by localDate (one findMany, not N+1); each list
    // stays oldest-first from the repo's `loggedAt: 'asc'` order.
    const mealsByDate = new Map<string, DayMealDto[]>();
    for (const meal of meals) {
      const list = mealsByDate.get(meal.localDate);
      const dto = DayMealDto.from(meal);
      if (list) {
        list.push(dto);
      } else {
        mealsByDate.set(meal.localDate, [dto]);
      }
    }

    const items = days.map((day) => {
      const consumed = totalsByDate.get(day.localDate);
      return {
        localDate: day.localDate,
        budgetKcal: day.budgetKcal,
        proteinTargetG: day.proteinTargetG,
        carbTargetG: day.carbTargetG,
        fatTargetG: day.fatTargetG,
        consumedKcal: consumed?.kcal ?? 0,
        consumedProteinG: Math.round(consumed?.proteinG ?? 0),
        consumedCarbG: Math.round(consumed?.carbG ?? 0),
        consumedFatG: Math.round(consumed?.fatG ?? 0),
        mealCount: consumed?.mealCount ?? 0,
        meals: mealsByDate.get(day.localDate) ?? [],
      };
    });

    const last = days.at(-1);
    const nextBefore = days.length === limit && last ? last.localDate : null;
    return { days: items, nextBefore };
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
   * Create today's Day, tolerating a concurrent first-write of the same day.
   * Delegates to a conflict-safe insert (INSERT .. ON CONFLICT DO NOTHING) so a
   * race on the (userId, localDate) unique never raises inside the caller's
   * transaction — a P2002 there would poison the whole meal write (Postgres
   * 25P02). The repository returns the winning row, ours or the racer's.
   */
  private createRaceSafe(
    userId: string,
    date: string,
    budget: Budget,
    tx?: TxClient,
  ): Promise<Day> {
    return this.repo.createDayIfAbsent({ userId, localDate: date, ...budget }, tx);
  }
}
