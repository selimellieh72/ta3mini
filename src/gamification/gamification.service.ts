import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TxClient, UnitOfWork } from '../prisma/unit-of-work';
import { GamificationRepository } from './gamification.repository';
import { QuestEventContext, questProgressDelta } from './quest-rules';

// XP for logging any meal (US-10). Positive by construction — XP is never
// deducted (rules/10 #3).
export const MEAL_XP = 10;
const MEAL_LOGGED_REASON = 'meal_logged';

// One quest's row in the GET /home payload.
export interface QuestView {
  code: string;
  title: string;
  progress: number;
  targetCount: number;
  completed: boolean;
  xpReward: number;
}

// Today's gamification slice for GET /home.
export interface DayState {
  xpToday: number;
  xpTotal: number;
  quests: QuestView[];
}

// XP + daily quests (rules/00). Holds no raw Prisma calls; the meal+XP+quest
// single transaction (D9) is owned by MealsService, which passes its `tx` into
// awardMealXp. Chat activity (Phase 4) owns its own tx via UnitOfWork.
@Injectable()
export class GamificationService {
  constructor(
    private readonly repo: GamificationRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * Grant meal XP and advance the meal-triggered quests, all inside the caller's
   * transaction (D9). Idempotent: the meal_logged XpEvent is guarded by
   * @@unique([mealId, reason]); a P2002 means this meal was already awarded, so
   * the whole call is a no-op returning 0. Quest-completion bonuses (null mealId)
   * are deduped by the DailyQuestState.completedAt guard instead. Returns the
   * total XP this call actually granted (meal + any quest bonuses).
   */
  async awardMealXp(
    userId: string,
    mealId: string,
    localDate: string,
    localHourOfLog: number,
    tx?: TxClient,
  ): Promise<{ xpGranted: number }> {
    try {
      await this.repo.createXpEvent(
        { userId, mealId, amount: MEAL_XP, reason: MEAL_LOGGED_REASON, localDate },
        tx,
      );
    } catch (error) {
      // A P2002 means this meal's XP was already granted (replay, D9) — no-op.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return { xpGranted: 0 };
      }
      throw error;
    }
    await this.repo.incrementXpTotal(userId, MEAL_XP, tx);

    const bonus = await this.advanceQuests(
      userId,
      localDate,
      { mealLogged: true, chatUsed: false, localHour: localHourOfLog },
      tx,
    );
    return { xpGranted: MEAL_XP + bonus };
  }

  /**
   * Advance the chat quest (USE_CHAT) and grant its bonus, in its own tx (Phase 4
   * calls this from the chat turn). Returns the XP granted this call.
   */
  async registerChatActivity(userId: string, localDate: string): Promise<{ xpGranted: number }> {
    const xpGranted = await this.uow.run((tx) =>
      this.advanceQuests(
        userId,
        localDate,
        { mealLogged: false, chatUsed: true, localHour: 0 },
        tx,
      ),
    );
    return { xpGranted };
  }

  /**
   * Today's XP + quest snapshot for GET /home. Lazily provisions progress-0
   * quest rows for every active quest so a fresh day still lists them (US-10).
   */
  async getDayState(userId: string, localDate: string): Promise<DayState> {
    const quests = await this.repo.findActiveQuests();
    await this.repo.ensureQuestStates(
      userId,
      localDate,
      quests.map((quest) => quest.id),
    );

    const [states, xpToday, xpTotal] = await Promise.all([
      this.repo.getQuestStates(userId, localDate),
      this.repo.xpTodayFor(userId, localDate),
      this.repo.getXpTotal(userId),
    ]);

    const questViews = states
      .map((state): QuestView => ({
        code: state.quest.code,
        title: state.quest.title,
        progress: Math.min(state.progress, state.quest.targetCount),
        targetCount: state.quest.targetCount,
        completed: state.completedAt !== null,
        xpReward: state.quest.xpReward,
      }))
      .sort((a, b) => a.code.localeCompare(b.code));

    return { xpToday, xpTotal, quests: questViews };
  }

  /**
   * Advance every active quest for one triggering event and grant each quest's
   * reward the first time it crosses its target. Returns the summed bonus XP.
   */
  private async advanceQuests(
    userId: string,
    localDate: string,
    ctx: QuestEventContext,
    tx?: TxClient,
  ): Promise<number> {
    const quests = await this.repo.findActiveQuests(tx);
    const now = new Date();
    let bonus = 0;

    for (const quest of quests) {
      const delta = questProgressDelta(quest.code, ctx);
      if (delta <= 0) {
        continue;
      }
      await this.repo.advanceQuestProgress(userId, quest.id, localDate, delta, tx);
      const justCompleted = await this.repo.markQuestCompleteIfReached(
        userId,
        quest.id,
        localDate,
        quest.targetCount,
        now,
        tx,
      );
      if (justCompleted && quest.xpReward > 0) {
        await this.repo.createXpEvent(
          {
            userId,
            mealId: null,
            amount: quest.xpReward,
            reason: `quest_complete:${quest.code}`,
            localDate,
          },
          tx,
        );
        await this.repo.incrementXpTotal(userId, quest.xpReward, tx);
        bonus += quest.xpReward;
      }
    }
    return bonus;
  }
}
