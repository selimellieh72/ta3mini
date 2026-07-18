import { Injectable, NotFoundException } from '@nestjs/common';
import { Meal, MealSource } from '@prisma/client';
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
   * existing meal — including a soft-deleted one, never resurrected (D9/D17).
   * (b) Seed re-match at save overrides the macros (D10). (c) The meal insert,
   * XP grant, and quest progress commit in one transaction.
   */
  async logMeal(userId: string, dto: CreateMealDto): Promise<MealWriteResult> {
    const existing = await this.repo.findByClientRequestId(userId, dto.clientRequestId);
    if (existing) {
      return this.withRing(userId, existing, 0, false);
    }
    const resolved = await this.resolveOnSave(dto);
    const { meal, xpGranted } = await this.persist(userId, dto.clientRequestId, resolved);
    return this.withRing(userId, meal, xpGranted, true);
  }

  /**
   * Copy a past meal to today with identical macros (US-11). Looks the source up
   * (404 if absent or foreign, rules/20 — 404 not 403), copies name/macros/
   * seedFoodId/source verbatim and skips seed re-matching (D18), then runs the
   * same idempotent meal+XP transaction.
   */
  async relogMeal(userId: string, mealId: string, dto: RelogMealDto): Promise<MealWriteResult> {
    const source = await this.repo.findOwnedMeal(userId, mealId);
    if (!source) {
      throw new NotFoundException({ error: 'meal_not_found' });
    }
    const existing = await this.repo.findByClientRequestId(userId, dto.clientRequestId);
    if (existing) {
      return this.withRing(userId, existing, 0, false);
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
    const { meal, xpGranted } = await this.persist(userId, dto.clientRequestId, verbatim);
    return this.withRing(userId, meal, xpGranted, true);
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
