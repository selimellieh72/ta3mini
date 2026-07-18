import { Injectable } from '@nestjs/common';
import { Meal, MealSource } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// Everything needed to insert a Meal row. seedFoodId is null unless a seed match
// won at save time (D10) or was copied verbatim on relog (D18).
export interface CreateMealData {
  userId: string;
  dayId: string;
  localDate: string;
  clientRequestId: string;
  name: string;
  kcal: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  source: MealSource;
  seedFoodId: string | null;
}

// The only class touching Prisma for the meals module (rules/00, D21). Queries
// only; the meal+XP+quest transaction boundary is owned by MealsService.
@Injectable()
export class MealsRepository {
  constructor(private readonly prisma: PrismaService) {}

  createMeal(data: CreateMealData, tx?: TxClient): Promise<Meal> {
    return (tx ?? this.prisma).meal.create({ data });
  }

  /**
   * The meal for an (userId, clientRequestId) — the idempotency lookup (D9).
   * Deliberately does NOT filter deletedAt: a replayed confirm must return a
   * soft-deleted meal as-is, never resurrect it (D17).
   */
  findByClientRequestId(
    userId: string,
    clientRequestId: string,
    tx?: TxClient,
  ): Promise<Meal | null> {
    return (tx ?? this.prisma).meal.findUnique({
      where: { userId_clientRequestId: { userId, clientRequestId } },
    });
  }

  /** A live (non-deleted) meal owned by the user, else null — reads filter deletedAt (D17). */
  findOwnedMeal(userId: string, mealId: string, tx?: TxClient): Promise<Meal | null> {
    return (tx ?? this.prisma).meal.findFirst({
      where: { id: mealId, userId, deletedAt: null },
    });
  }

  /**
   * Soft-delete a live meal the user owns (D17). Guarded updateMany on
   * (id, userId, deletedAt: null) so a foreign or already-deleted meal is a
   * no-op — returns true iff exactly one row was flipped.
   */
  async softDelete(userId: string, mealId: string, now: Date, tx?: TxClient): Promise<boolean> {
    const result = await (tx ?? this.prisma).meal.updateMany({
      where: { id: mealId, userId, deletedAt: null },
      data: { deletedAt: now },
    });
    return result.count === 1;
  }

  /** A day's live meals, oldest first — for the ring/macros and GET /home. */
  listForDay(userId: string, localDate: string, tx?: TxClient): Promise<Meal[]> {
    return (tx ?? this.prisma).meal.findMany({
      where: { userId, localDate, deletedAt: null },
      orderBy: { loggedAt: 'asc' },
    });
  }

  /** Most-recent live meals, one per distinct name — the relog picker (US-11). */
  findRecentDistinct(userId: string, limit: number, tx?: TxClient): Promise<Meal[]> {
    return (tx ?? this.prisma).meal.findMany({
      where: { userId, deletedAt: null },
      orderBy: { loggedAt: 'desc' },
      distinct: ['name'],
      take: limit,
    });
  }
}
