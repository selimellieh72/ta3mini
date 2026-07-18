import { Injectable } from '@nestjs/common';
import { Day, Meal } from '@prisma/client';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { computeRing, sumConsumed } from '../common/utils/ring';
import { DaysService } from '../days/days.service';
import { DayState, GamificationService } from '../gamification/gamification.service';
import { MealsService } from '../meals/meals.service';
import {
  HomeMacrosDto,
  HomeMealDto,
  HomeQuestDto,
  HomeResponseDto,
  HomeTodayDto,
  HomeUserDto,
} from './dto/home-response.dto';

// The one-directional composite hub for the SPA main screen (US-16). Assembles
// today's day + meals + XP/quests into a single DB-only payload — zero LLM calls
// (rules/00, rules/20). Holds no raw Prisma calls; every read goes through an
// imported feature service. dailySuggestion (Phase 5) and thread (Phase 4) are
// stubbed until those phases wire them.
@Injectable()
export class HomeService {
  constructor(
    private readonly days: DaysService,
    private readonly meals: MealsService,
    private readonly gamification: GamificationService,
  ) {}

  async getHome(principal: AuthUser): Promise<HomeResponseDto> {
    const { day, timezone } = await this.days.ensureDayForUser(principal.userId);
    const [meals, dayState] = await Promise.all([
      this.meals.listForDay(principal.userId, day.localDate),
      this.gamification.getDayState(principal.userId, day.localDate),
    ]);

    return {
      user: buildUser(principal, timezone, dayState.xpTotal),
      today: buildToday(day, meals),
      macros: buildMacros(day, meals),
      meals: meals.map(toHomeMeal),
      quests: dayState.quests.map(toHomeQuest),
      // TODO(Phase 5): SuggestionsService.getDailyCard — null while the LLM card
      // does not exist yet (null if the LLM was down, §5).
      dailySuggestion: null,
      // TODO(Phase 4): ChatService today's thread (last <=10) — empty for now.
      thread: [],
    };
  }
}

function buildUser(principal: AuthUser, timezone: string, xpTotal: number): HomeUserDto {
  return { id: principal.userId, email: principal.email, timezone, xpTotal };
}

function buildToday(day: Day, meals: Meal[]): HomeTodayDto {
  const totals = sumConsumed(meals);
  const ring = computeRing(day.budgetKcal, totals.kcal);
  return {
    localDate: day.localDate,
    budgetKcal: ring.budgetKcal,
    consumedKcal: ring.consumedKcal,
    remainingKcal: ring.remainingKcal,
    status: ring.status,
    overBy: ring.overBy,
  };
}

function buildMacros(day: Day, meals: Meal[]): HomeMacrosDto {
  const totals = sumConsumed(meals);
  return {
    protein: { consumed: Math.round(totals.proteinG), target: day.proteinTargetG },
    carb: { consumed: Math.round(totals.carbG), target: day.carbTargetG },
    fat: { consumed: Math.round(totals.fatG), target: day.fatTargetG },
  };
}

function toHomeMeal(meal: Meal): HomeMealDto {
  return {
    id: meal.id,
    name: meal.name,
    kcal: meal.kcal,
    proteinG: meal.proteinG,
    carbG: meal.carbG,
    fatG: meal.fatG,
    source: meal.source,
    loggedAt: meal.loggedAt.toISOString(),
  };
}

function toHomeQuest(quest: DayState['quests'][number]): HomeQuestDto {
  return {
    code: quest.code,
    title: quest.title,
    progress: quest.progress,
    targetCount: quest.targetCount,
    completed: quest.completed,
    xpReward: quest.xpReward,
  };
}
