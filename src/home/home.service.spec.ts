import { Test } from '@nestjs/testing';
import { Day, Meal, MealSource } from '@prisma/client';
import { ChatService } from '../chat/chat.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { DaysService } from '../days/days.service';
import { DayState, GamificationService } from '../gamification/gamification.service';
import { MealsService } from '../meals/meals.service';
import { SuggestionsService } from '../suggestions/suggestions.service';
import { HomeService } from './home.service';

// Service tier: faked feature services (rules/40). Proves the ring math at its
// green/yellow/over boundaries, the exact §5 payload shape, and that an absent
// cached suggestion (LLM down or not yet generated) degrades to a null card
// without failing /home (rules/00, rules/20 — home is DB-only via peekDailyCard).
describe('HomeService', () => {
  let service: HomeService;
  let days: { ensureDayForUser: jest.Mock; findDay: jest.Mock };
  let meals: { listForDay: jest.Mock };
  let gamification: { getDayState: jest.Mock };
  let chat: { getTodayThread: jest.Mock };
  let suggestions: { peekDailyCard: jest.Mock };

  const principal: AuthUser = { userId: 'u1', email: 'user@example.com' };

  const suggestionCard = {
    text: 'You have room for a light dinner.',
    meal: { name: 'Grilled chicken with fattoush', kcal: 520 },
  };

  const day: Day = {
    id: 'day1',
    userId: 'u1',
    localDate: '2026-07-19',
    budgetKcal: 2000,
    proteinTargetG: 150,
    carbTargetG: 210,
    fatTargetG: 70,
    createdAt: new Date(),
  };

  const dayState: DayState = {
    xpToday: 30,
    xpTotal: 1240,
    quests: [
      {
        code: 'LOG_3',
        title: 'Log 3 meals',
        progress: 2,
        targetCount: 3,
        completed: false,
        xpReward: 20,
      },
    ],
  };

  function meal(kcal: number, macros: Partial<Meal> = {}): Meal {
    return {
      id: 'm1',
      userId: 'u1',
      dayId: 'day1',
      localDate: '2026-07-19',
      clientRequestId: 'req-1',
      name: 'Shawarma sandwich',
      kcal,
      proteinG: 28,
      carbG: 52,
      fatG: 30,
      source: MealSource.SEED,
      seedFoodId: 'seed-shawarma',
      loggedAt: new Date('2026-07-19T09:00:00.000Z'),
      deletedAt: null,
      ...macros,
    };
  }

  beforeEach(async () => {
    days = {
      ensureDayForUser: jest.fn().mockResolvedValue({ day, timezone: 'Asia/Beirut' }),
      findDay: jest.fn(),
    };
    meals = { listForDay: jest.fn().mockResolvedValue([]) };
    gamification = { getDayState: jest.fn().mockResolvedValue(dayState) };
    chat = { getTodayThread: jest.fn().mockResolvedValue([]) };
    suggestions = { peekDailyCard: jest.fn().mockResolvedValue(suggestionCard) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        HomeService,
        { provide: DaysService, useValue: days },
        { provide: MealsService, useValue: meals },
        { provide: GamificationService, useValue: gamification },
        { provide: ChatService, useValue: chat },
        { provide: SuggestionsService, useValue: suggestions },
      ],
    }).compile();

    service = moduleRef.get(HomeService);
  });

  it('assembles the exact §5 payload shape (green case)', async () => {
    meals.listForDay.mockResolvedValue([meal(1000)]);

    const home = await service.getHome(principal);

    expect(home).toEqual({
      user: { id: 'u1', email: 'user@example.com', timezone: 'Asia/Beirut', xpTotal: 1240 },
      today: {
        localDate: '2026-07-19',
        budgetKcal: 2000,
        consumedKcal: 1000,
        remainingKcal: 1000,
        status: 'green',
        overBy: 0,
      },
      macros: {
        protein: { consumed: 28, target: 150 },
        carb: { consumed: 52, target: 210 },
        fat: { consumed: 30, target: 70 },
      },
      meals: [
        {
          id: 'm1',
          name: 'Shawarma sandwich',
          kcal: 1000,
          proteinG: 28,
          carbG: 52,
          fatG: 30,
          source: MealSource.SEED,
          loggedAt: '2026-07-19T09:00:00.000Z',
        },
      ],
      quests: dayState.quests,
      dailySuggestion: suggestionCard,
      thread: [],
    });
  });

  it('degrades to a null card when no suggestion is cached, rest of the payload intact', async () => {
    meals.listForDay.mockResolvedValue([meal(1000)]);
    // peekDailyCard is DB-only: a cache miss (LLM down or card not yet generated)
    // or a malformed stored payload resolves to null — it never throws (rules/20).
    suggestions.peekDailyCard.mockResolvedValue(null);

    const home = await service.getHome(principal);

    expect(home.dailySuggestion).toBeNull();
    expect(home.user).toEqual({
      id: 'u1',
      email: 'user@example.com',
      timezone: 'Asia/Beirut',
      xpTotal: 1240,
    });
    expect(home.today.consumedKcal).toBe(1000);
    expect(home.meals).toHaveLength(1);
    expect(home.quests).toEqual(dayState.quests);
    expect(home.thread).toEqual([]);
  });

  it('is green at exactly 85% of budget (boundary)', async () => {
    meals.listForDay.mockResolvedValue([meal(1700)]);
    const home = await service.getHome(principal);
    expect(home.today.status).toBe('green');
    expect(home.today.overBy).toBe(0);
  });

  it('is yellow just over 85%', async () => {
    meals.listForDay.mockResolvedValue([meal(1701)]);
    const home = await service.getHome(principal);
    expect(home.today.status).toBe('yellow');
  });

  it('is yellow at exactly 100% of budget (boundary)', async () => {
    meals.listForDay.mockResolvedValue([meal(2000)]);
    const home = await service.getHome(principal);
    expect(home.today.status).toBe('yellow');
    expect(home.today.overBy).toBe(0);
    expect(home.today.remainingKcal).toBe(0);
  });

  it('is over past 100%, with overBy = consumed - budget', async () => {
    meals.listForDay.mockResolvedValue([meal(2100)]);
    const home = await service.getHome(principal);
    expect(home.today.status).toBe('over');
    expect(home.today.overBy).toBe(100);
    expect(home.today.remainingKcal).toBe(-100);
  });

  it('handles an empty day: zero consumed, green, remaining = budget', async () => {
    meals.listForDay.mockResolvedValue([]);
    const home = await service.getHome(principal);
    expect(home.today).toEqual({
      localDate: '2026-07-19',
      budgetKcal: 2000,
      consumedKcal: 0,
      remainingKcal: 2000,
      status: 'green',
      overBy: 0,
    });
    expect(home.macros.protein.consumed).toBe(0);
  });
});
