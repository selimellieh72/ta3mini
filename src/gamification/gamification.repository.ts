import { Injectable } from '@nestjs/common';
import { DailyQuestState, Quest, XpEvent } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TxClient } from '../prisma/unit-of-work';

// One XP grant. `mealId` is null for quest-completion bonuses — the meal-scoped
// @@unique([mealId, reason]) can't dedupe those (Postgres treats nulls as
// distinct), so their idempotency is guarded by DailyQuestState.completedAt.
export interface CreateXpEventData {
  userId: string;
  mealId: string | null;
  amount: number;
  reason: string;
  localDate: string;
}

// A DailyQuestState joined with its Quest — what GET /home renders per quest.
export type QuestStateWithQuest = DailyQuestState & { quest: Quest };

// The only class touching Prisma for the gamification module (rules/00, D21).
// Queries only; transaction boundaries stay with the caller (MealsService owns
// the meal+XP+quest tx; GamificationService owns the chat-activity tx).
@Injectable()
export class GamificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  createXpEvent(data: CreateXpEventData, tx?: TxClient): Promise<XpEvent> {
    return (tx ?? this.prisma).xpEvent.create({ data });
  }

  /** Bump the denormalized User.xpTotal cache in the same tx as the XpEvent (rules/10 #7). */
  async incrementXpTotal(userId: string, amount: number, tx?: TxClient): Promise<void> {
    await (tx ?? this.prisma).user.update({
      where: { id: userId },
      data: { xpTotal: { increment: amount } },
    });
  }

  /** The denormalized XP cache for the user (module-scoped read of User, D21). */
  async getXpTotal(userId: string, tx?: TxClient): Promise<number> {
    const user = await (tx ?? this.prisma).user.findUnique({
      where: { id: userId },
      select: { xpTotal: true },
    });
    return user?.xpTotal ?? 0;
  }

  /** SUM(XpEvent.amount) for the user's local day — the "XP earned today" figure. */
  async xpTodayFor(userId: string, localDate: string, tx?: TxClient): Promise<number> {
    const agg = await (tx ?? this.prisma).xpEvent.aggregate({
      where: { userId, localDate },
      _sum: { amount: true },
    });
    return agg._sum.amount ?? 0;
  }

  findActiveQuests(tx?: TxClient): Promise<Quest[]> {
    return (tx ?? this.prisma).quest.findMany({ where: { active: true } });
  }

  /** Lazily provision progress-0 rows for the given quests; existing rows untouched. */
  async ensureQuestStates(
    userId: string,
    localDate: string,
    questIds: string[],
    tx?: TxClient,
  ): Promise<void> {
    if (questIds.length === 0) {
      return;
    }
    await (tx ?? this.prisma).dailyQuestState.createMany({
      data: questIds.map((questId) => ({ userId, questId, localDate })),
      skipDuplicates: true,
    });
  }

  /** Atomic upsert-and-increment of one quest's daily progress (race-safe). */
  async advanceQuestProgress(
    userId: string,
    questId: string,
    localDate: string,
    delta: number,
    tx?: TxClient,
  ): Promise<void> {
    await (tx ?? this.prisma).dailyQuestState.upsert({
      where: { userId_questId_localDate: { userId, questId, localDate } },
      create: { userId, questId, localDate, progress: delta },
      update: { progress: { increment: delta } },
    });
  }

  /**
   * Stamp completedAt only when the quest is un-completed AND its progress has
   * reached the target — a guarded updateMany, so exactly one caller wins the
   * completion and the xpReward is granted once (the completedAt idempotency
   * guard for null-mealId bonuses). Returns true iff this call did the stamping.
   */
  async markQuestCompleteIfReached(
    userId: string,
    questId: string,
    localDate: string,
    targetCount: number,
    now: Date,
    tx?: TxClient,
  ): Promise<boolean> {
    const result = await (tx ?? this.prisma).dailyQuestState.updateMany({
      where: {
        userId,
        questId,
        localDate,
        completedAt: null,
        progress: { gte: targetCount },
      },
      data: { completedAt: now },
    });
    return result.count === 1;
  }

  /** Active quests' daily states, each joined with its Quest, for GET /home. */
  getQuestStates(userId: string, localDate: string, tx?: TxClient): Promise<QuestStateWithQuest[]> {
    return (tx ?? this.prisma).dailyQuestState.findMany({
      where: { userId, localDate, quest: { active: true } },
      include: { quest: true },
    });
  }
}
