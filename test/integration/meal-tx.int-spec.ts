import { ActivityLevel, GoalPace, MealSource, PrismaClient, Sex, User } from '@prisma/client';
import { DaysRepository } from '../../src/days/days.repository';
import { DaysService } from '../../src/days/days.service';
import { GamificationRepository } from '../../src/gamification/gamification.repository';
import { GamificationService } from '../../src/gamification/gamification.service';
import { CreateMealDto } from '../../src/meals/dto/create-meal.dto';
import { MealsRepository } from '../../src/meals/meals.repository';
import { MealsService } from '../../src/meals/meals.service';
import { SeedFoodsRepository } from '../../src/meals/seed-foods.repository';
import { SeedFoodsService } from '../../src/meals/seed-foods.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { UnitOfWork } from '../../src/prisma/unit-of-work';
import { resetDb } from '../support/test-db';

// Repository/integration tier (rules/40): the real object graph against the test
// Postgres. Proves the meal + XpEvent + xpTotal write is one transaction (D9) —
// it all lands together, and a failure after createMeal rolls the meal back too.
describe('Meal write transaction (integration)', () => {
  let prisma: PrismaClient;
  let mealsService: MealsService;
  let gamification: GamificationService;

  const dto: CreateMealDto = {
    clientRequestId: '11111111-1111-4111-8111-111111111111',
    name: 'Grilled fish',
    kcal: 400,
    proteinG: 40,
    carbG: 0,
    fatG: 15,
    source: MealSource.MANUAL,
  };

  beforeAll(() => {
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    const service = prisma as PrismaService;
    const uow = new UnitOfWork(service);
    const days = new DaysService(new DaysRepository(service));
    gamification = new GamificationService(new GamificationRepository(service), uow);
    const seedFoods = new SeedFoodsService(new SeedFoodsRepository(service));
    mealsService = new MealsService(
      new MealsRepository(service),
      days,
      gamification,
      seedFoods,
      uow,
    );
  });

  async function seedOnboardedUser(): Promise<User> {
    const user = await prisma.user.create({ data: { email: 'tx@example.com' } });
    await prisma.profile.create({
      data: {
        userId: user.id,
        age: 28,
        sex: Sex.MALE,
        heightCm: 175,
        weightKg: 72,
        activity: ActivityLevel.MODERATE,
        goalPace: GoalPace.MILD,
      },
    });
    return user;
  }

  it('commits Meal + XpEvent + xpTotal together', async () => {
    const user = await seedOnboardedUser();

    const result = await mealsService.logMeal(user.id, dto);

    expect(result.created).toBe(true);
    expect(result.xpGranted).toBe(10);
    expect(result.today.consumedKcal).toBe(400);

    const meals = await prisma.meal.findMany({ where: { userId: user.id } });
    expect(meals).toHaveLength(1);
    expect(meals[0]?.source).toBe(MealSource.MANUAL);

    const xpEvents = await prisma.xpEvent.findMany({ where: { userId: user.id } });
    expect(xpEvents).toHaveLength(1);
    expect(xpEvents[0]?.amount).toBe(10);
    expect(xpEvents[0]?.reason).toBe('meal_logged');

    const refreshed = await prisma.user.findUnique({ where: { id: user.id } });
    expect(refreshed?.xpTotal).toBe(10);
  });

  it('rolls the meal (and its day) back when the XP grant throws inside the tx', async () => {
    const user = await seedOnboardedUser();
    jest.spyOn(gamification, 'awardMealXp').mockRejectedValue(new Error('boom after createMeal'));

    await expect(mealsService.logMeal(user.id, dto)).rejects.toThrow('boom after createMeal');

    expect(await prisma.meal.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.day.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.xpEvent.count({ where: { userId: user.id } })).toBe(0);
    const refreshed = await prisma.user.findUnique({ where: { id: user.id } });
    expect(refreshed?.xpTotal).toBe(0);
  });
});
