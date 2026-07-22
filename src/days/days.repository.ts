import { Injectable } from '@nestjs/common';
import { Day, Meal, Profile } from '@prisma/client';
import { Budget } from '../common/utils/mifflin';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// What createDay needs: the day key plus the frozen budget snapshot.
export interface CreateDayData {
  userId: string;
  localDate: string;
  budgetKcal: number;
  proteinTargetG: number;
  carbTargetG: number;
  fatTargetG: number;
}

// A local day's consumed totals, summed from its live meals (deletedAt: null).
export interface MealDayTotals {
  localDate: string;
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  mealCount: number;
}

// The only class touching Prisma for the days module (rules/00, D21). Queries
// only; transaction boundaries stay with callers via the optional `tx`.
// Module-scoped, not table-scoped: it reads Profile for ensureDay without
// importing the profile module, which keeps the module DAG intact.
@Injectable()
export class DaysRepository {
  constructor(private readonly prisma: PrismaService) {}

  findDay(userId: string, localDate: string, tx?: TxClient): Promise<Day | null> {
    return (tx ?? this.prisma).day.findUnique({
      where: { userId_localDate: { userId, localDate } },
    });
  }

  createDay(data: CreateDayData, tx?: TxClient): Promise<Day> {
    return (tx ?? this.prisma).day.create({ data });
  }

  /**
   * Conflict-safe Day insert (D4): `createMany({ skipDuplicates: true })`
   * compiles to `INSERT .. ON CONFLICT DO NOTHING`, so a concurrent first-write
   * racing the `(userId, localDate)` unique never raises P2002 — which, inside
   * the meal-write transaction, would abort the whole tx (Postgres 25P02).
   * Returns the winning row (ours or the racer's); it always exists post-insert.
   */
  async createDayIfAbsent(data: CreateDayData, tx?: TxClient): Promise<Day> {
    const client = tx ?? this.prisma;
    await client.day.createMany({ data, skipDuplicates: true });
    const day = await client.day.findUnique({
      where: { userId_localDate: { userId: data.userId, localDate: data.localDate } },
    });
    if (!day) {
      throw new Error('createDayIfAbsent: Day row missing after conflict-safe insert');
    }
    return day;
  }

  /** Overwrite the four budget columns of one Day (US-04 PATCH path). */
  updateDayBudget(dayId: string, budget: Budget, tx?: TxClient): Promise<Day> {
    return (tx ?? this.prisma).day.update({
      where: { id: dayId },
      data: budget,
    });
  }

  /** The user's Profile for ensureDay's budget calc (module-scoped read, D21). */
  findProfileForUser(userId: string, tx?: TxClient): Promise<Profile | null> {
    return (tx ?? this.prisma).profile.findUnique({ where: { userId } });
  }

  /**
   * The user's IANA timezone — needed to key today's Day when the caller only
   * has a userId (meals write, GET /home). Module-scoped read of User (D21),
   * mirroring findProfileForUser.
   */
  async getUserTimezone(userId: string, tx?: TxClient): Promise<string | null> {
    const user = await (tx ?? this.prisma).user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return user?.timezone ?? null;
  }

  /**
   * A page of the user's past Day snapshots, newest first (US-12). `before` is
   * an exclusive localDate cursor — string comparison works because localDate is
   * zero-padded 'YYYY-MM-DD' (rules/10 #1); omit it for the first page.
   */
  listHistory(
    userId: string,
    before: string | undefined,
    limit: number,
    tx?: TxClient,
  ): Promise<Day[]> {
    return (tx ?? this.prisma).day.findMany({
      where: { userId, ...(before !== undefined ? { localDate: { lt: before } } : {}) },
      orderBy: { localDate: 'desc' },
      take: limit,
    });
  }

  /**
   * One groupBy summing each given local day's live meals (deletedAt: null,
   * rules/10 #11) — kcal + macros + count, keyed by localDate. Avoids the N+1 of
   * per-day queries; days with no meals simply don't appear (the caller
   * zero-fills them). Reads Meal within the days module to keep the module DAG
   * intact — repositories are module-scoped, not table-scoped (D21).
   */
  async sumMealsByLocalDate(
    userId: string,
    localDates: string[],
    tx?: TxClient,
  ): Promise<MealDayTotals[]> {
    if (localDates.length === 0) {
      return [];
    }
    const grouped = await (tx ?? this.prisma).meal.groupBy({
      by: ['localDate'],
      where: { userId, localDate: { in: localDates }, deletedAt: null },
      _sum: { kcal: true, proteinG: true, carbG: true, fatG: true },
      _count: { _all: true },
    });
    return grouped.map((row) => ({
      localDate: row.localDate,
      kcal: row._sum.kcal ?? 0,
      proteinG: row._sum.proteinG ?? 0,
      carbG: row._sum.carbG ?? 0,
      fatG: row._sum.fatG ?? 0,
      mealCount: row._count._all,
    }));
  }

  /**
   * The live meals for a page of local days in ONE query (US-11 relog) —
   * `findMany` over the page's localDates, `deletedAt: null` (rules/10 #11), so
   * the history can offer "log again" on any past meal without an N+1. Oldest
   * first within each day (matching GET /home); the caller groups by localDate.
   * Reads Meal within the days module — repositories are module-scoped (D21).
   */
  listMealsByLocalDate(userId: string, localDates: string[], tx?: TxClient): Promise<Meal[]> {
    if (localDates.length === 0) {
      return Promise.resolve([]);
    }
    return (tx ?? this.prisma).meal.findMany({
      where: { userId, localDate: { in: localDates }, deletedAt: null },
      orderBy: { loggedAt: 'asc' },
    });
  }
}
