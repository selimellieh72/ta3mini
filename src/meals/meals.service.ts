import { Injectable, NotFoundException } from '@nestjs/common';
import { Meal, MealSource, Prisma } from '@prisma/client';
import { localHour } from '../common/utils/local-day';
import { computeRing, Ring, sumConsumed } from '../common/utils/ring';
import { DaysService } from '../days/days.service';
import { GamificationService } from '../gamification/gamification.service';
import { TxClient, UnitOfWork } from '../prisma/unit-of-work';
import { CreateMealDto, RelogMealDto } from './dto/create-meal.dto';
import { MealsRepository } from './meals.repository';
import { SeedFoodsService } from './seed-foods.service';

// What POST /meals and POST /meals/:id/relog return: the persisted meal, the XP
// this write granted, whether it was newly created (201) vs an idempotent replay
// (200), and today's fresh ring.
export interface MealWriteResult {
  meal: Meal;
  xpGranted: number;
  created: boolean;
  today: Ring;
}

// The macros a meal is persisted with, after seed re-match (D10) or verbatim copy.
interface ResolvedMacros {
  name: string;
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  source: MealSource;
  seedFoodId: string | null;
}

// Meal writes, re-log, delete (rules/00). Owns the meal+XP+quest single
// transaction (D9): ensureDay → createMeal → awardMealXp all commit together, or
// none do. Holds no raw Prisma calls; XP effects go through GamificationService.
@Injectable()
export class MealsService {
  constructor(
    private readonly repo: MealsRepository,
    private readonly days: DaysService,
    private readonly gamification: GamificationService,
    private readonly seedFoods: SeedFoodsService,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * Confirm & persist a meal (US-05). (a) An idempotent replay returns the
   * existing meal — including a soft-deleted one, never resurrected (D9/D17) —
   * whether it was found up-front or a concurrent twin won the write race
   * (P2002, handled in persistOrReplay). (b) Seed re-match at save overrides the
   * macros (D10). (c) The meal insert, XP grant, and quest progress commit in
   * one transaction.
   */
  async logMeal(userId: string, dto: CreateMealDto): Promise<MealWriteResult> {
    const existing = await this.repo.findByClientRequestId(userId, dto.clientRequestId);
    if (existing) {
      return this.withRing(userId, existing, 0, false);
    }
    const resolved = await this.resolveOnSave(dto);
    return this.persistOrReplay(userId, dto.clientRequestId, resolved);
  }

  /**
   * Copy a past meal to today with identical macros (US-11). The idempotency
   * replay is checked FIRST (D9): a retry of an already-created relog returns
   * that meal even if the source has since been deleted — resolving the source
   * up-front would 404 a legitimate replay. Only when there's no replay does it
   * look the source up (404 if absent or foreign, rules/20 — 404 not 403), copy
   * name/macros/seedFoodId/source verbatim, skip seed re-matching (D18), and run
   * the same idempotent meal+XP transaction.
   */
  async relogMeal(userId: string, mealId: string, dto: RelogMealDto): Promise<MealWriteResult> {
    const existing = await this.repo.findByClientRequestId(userId, dto.clientRequestId);
    if (existing) {
      return this.withRing(userId, existing, 0, false);
    }
    const source = await this.repo.findOwnedMeal(userId, mealId);
    if (!source) {
      throw new NotFoundException({ error: 'meal_not_found' });
    }
    const verbatim: ResolvedMacros = {
      name: source.name,
      kcal: source.kcal,
      proteinG: source.proteinG,
      carbG: source.carbG,
      fatG: source.fatG,
      source: source.source,
      seedFoodId: source.seedFoodId,
    };
    return this.persistOrReplay(userId, dto.clientRequestId, verbatim);
  }

  /** Soft-delete a mislogged meal (D17). 404 if not owned or already deleted; XP stays (US-10). */
  async deleteMeal(userId: string, mealId: string): Promise<{ deleted: true }> {
    const deleted = await this.repo.softDelete(userId, mealId, new Date());
    if (!deleted) {
      throw new NotFoundException({ error: 'meal_not_found' });
    }
    return { deleted: true };
  }

  /** A day's live meals (GET /home). */
  listForDay(userId: string, localDate: string): Promise<Meal[]> {
    return this.repo.listForDay(userId, localDate);
  }

  // The transactional core shared by log + relog (D9): the day snapshot, the
  // meal insert, and the XP/quest grant all commit together.
  private persist(
    userId: string,
    clientRequestId: string,
    macros: ResolvedMacros,
  ): Promise<{ meal: Meal; xpGranted: number }> {
    return this.uow.run(async (tx: TxClient) => {
      const { day, timezone } = await this.days.ensureDayForUser(userId, tx);
      const meal = await this.repo.createMeal(
        {
          userId,
          dayId: day.id,
          localDate: day.localDate,
          clientRequestId,
          name: macros.name,
          kcal: macros.kcal,
          proteinG: macros.proteinG,
          carbG: macros.carbG,
          fatG: macros.fatG,
          source: macros.source,
          seedFoodId: macros.seedFoodId,
        },
        tx,
      );
      const { xpGranted } = await this.gamification.awardMealXp(
        userId,
        meal.id,
        day.localDate,
        localHour(timezone, new Date()),
        tx,
      );
      return { meal, xpGranted };
    });
  }

  // Run the meal+XP transaction, but treat a lost idempotency race as a replay
  // (D9): two requests with the same clientRequestId both pass the up-front
  // findByClientRequestId check, then the loser's insert trips
  // @@unique([userId, clientRequestId]) as P2002 and its tx rolls back. Once
  // rolled back, re-fetch the winner and return it as a replay (created=false,
  // xpGranted 0) rather than surfacing a 500. Any other P2002 (a different
  // unique) is rethrown untouched.
  private async persistOrReplay(
    userId: string,
    clientRequestId: string,
    macros: ResolvedMacros,
  ): Promise<MealWriteResult> {
    try {
      const { meal, xpGranted } = await this.persist(userId, clientRequestId, macros);
      return this.withRing(userId, meal, xpGranted, true);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        this.isClientRequestIdConflict(error)
      ) {
        const existing = await this.repo.findByClientRequestId(userId, clientRequestId);
        if (existing) {
          return this.withRing(userId, existing, 0, false);
        }
      }
      throw error;
    }
  }

  // True iff a P2002 names the [userId, clientRequestId] idempotency key rather
  // than some other unique reachable in the tx (e.g. XpEvent's [mealId, reason]).
  // Postgres reports the offending fields as an array; the default index name
  // (…_clientRequestId_key) is handled too for driver portability.
  private isClientRequestIdConflict(error: Prisma.PrismaClientKnownRequestError): boolean {
    const target = error.meta?.target;
    if (Array.isArray(target)) {
      return target.includes('clientRequestId');
    }
    return typeof target === 'string' && target.includes('clientRequestId');
  }

  // Seed re-match at save (D10): a name match overrides macros with seed values
  // and stamps source=SEED; otherwise the client's numbers stand.
  private async resolveOnSave(dto: CreateMealDto): Promise<ResolvedMacros> {
    const seed = await this.seedFoods.match(dto.name);
    if (seed) {
      return {
        name: dto.name,
        kcal: seed.kcal,
        proteinG: seed.proteinG,
        carbG: seed.carbG,
        fatG: seed.fatG,
        source: MealSource.SEED,
        seedFoodId: seed.id,
      };
    }
    return {
      name: dto.name,
      kcal: dto.kcal,
      proteinG: dto.proteinG,
      carbG: dto.carbG,
      fatG: dto.fatG,
      source: dto.source ?? MealSource.MANUAL,
      seedFoodId: null,
    };
  }

  // Attach today's fresh ring, computed for the meal's own local day.
  private async withRing(
    userId: string,
    meal: Meal,
    xpGranted: number,
    created: boolean,
  ): Promise<MealWriteResult> {
    const [day, meals] = await Promise.all([
      this.days.findDay(userId, meal.localDate),
      this.repo.listForDay(userId, meal.localDate),
    ]);
    const totals = sumConsumed(meals);
    const today = computeRing(day?.budgetKcal ?? 0, totals.kcal);
    return { meal, xpGranted, created, today };
  }
}
