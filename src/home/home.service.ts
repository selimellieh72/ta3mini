import { Injectable } from '@nestjs/common';
import { Day, Meal } from '@prisma/client';
import { ChatService, ChatThreadMessageView } from '../chat/chat.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { computeRing, sumConsumed } from '../common/utils/ring';
import { DaysService } from '../days/days.service';
import { DayState, GamificationService } from '../gamification/gamification.service';
import { MealsService } from '../meals/meals.service';
import { SuggestionCard } from '../suggestions/suggestion-protocol';
import { SuggestionsService } from '../suggestions/suggestions.service';
import {
  HomeMacrosDto,
  HomeMealDto,
  HomeQuestDto,
  HomeResponseDto,
  HomeSuggestionDto,
  HomeThreadMessageDto,
  HomeTodayDto,
  HomeUserDto,
} from './dto/home-response.dto';

// The one-directional composite hub for the SPA main screen (US-16). Assembles
// today's day + meals + XP/quests + chat thread + daily suggestion card into a
// single payload. Every read is DB-only through an imported feature service —
// GET /home makes NO LLM calls (rules/20: single composite load, target < 200 ms;
// rules/00 hard invariant). The daily card is read from cache via
// SuggestionsService.peekDailyCard; generation happens only in GET
// /suggestions/daily. A missing or malformed card degrades to null (§5).
@Injectable()
export class HomeService {
  constructor(
    private readonly days: DaysService,
    private readonly meals: MealsService,
    private readonly gamification: GamificationService,
    private readonly chat: ChatService,
    private readonly suggestions: SuggestionsService,
  ) {}

  async getHome(principal: AuthUser): Promise<HomeResponseDto> {
    const { day, timezone } = await this.days.ensureDayForUser(principal.userId);
    const [meals, dayState, thread, dailySuggestion] = await Promise.all([
      this.meals.listForDay(principal.userId, day.localDate),
      this.gamification.getDayState(principal.userId, day.localDate),
      this.chat.getTodayThread(principal.userId),
      this.loadSuggestion(principal.userId),
    ]);

    return {
      user: buildUser(principal, timezone, dayState.xpTotal),
      today: buildToday(day, meals),
      macros: buildMacros(day, meals),
      meals: meals.map(toHomeMeal),
      quests: dayState.quests.map(toHomeQuest),
      dailySuggestion,
      thread: thread.map(toHomeThreadMessage),
    };
  }

  // The daily card is read from cache only (rules/20: GET /home is DB-only, never
  // 503s on the LLM). peekDailyCard never touches the model and returns null on a
  // cache miss or a malformed stored payload, so home degrades to a null card
  // (§5); generation lives in GET /suggestions/daily.
  private async loadSuggestion(userId: string): Promise<HomeSuggestionDto | null> {
    const card = await this.suggestions.peekDailyCard(userId);
    return card ? toHomeSuggestion(card) : null;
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

// The lighter thread shape home exposes (role/content/createdAt only — §5).
function toHomeThreadMessage(message: ChatThreadMessageView): HomeThreadMessageDto {
  return {
    role: message.role,
    content: message.content,
    createdAt: message.createdAt.toISOString(),
  };
}

// The suggestion card as the §5 dailySuggestion shape (text + optional meal).
function toHomeSuggestion(card: SuggestionCard): HomeSuggestionDto {
  if (card.meal) {
    return { text: card.text, meal: { name: card.meal.name, kcal: card.meal.kcal } };
  }
  return { text: card.text };
}
