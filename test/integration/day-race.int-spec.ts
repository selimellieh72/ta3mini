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

// Integration tier (rules/40): the real object graph against the test Postgres.
// Proves F5 — lazy Day creation is conflict-safe (INSERT .. ON CONFLICT DO
// NOTHING) so a concurrent first-write of the same day never raises P2002 inside
// the meal-write transaction (which would poison it, Postgres 25P02).
describe('Day-creation race (integration)', () => {
  let prisma: PrismaClient;
  let daysRepo: DaysRepository;
  let mealsRepo: MealsRepository;
  let uow: UnitOfWork;
  let mealsService: MealsService;

  const budget = { budgetKcal: 2100, proteinTargetG: 150, carbTargetG: 210, fatTargetG: 70 };

  beforeAll(() => {
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    const service = prisma as PrismaService;
    uow = new UnitOfWork(service);
    daysRepo = new DaysRepository(service);
    mealsRepo = new MealsRepository(service);
    const days = new DaysService(daysRepo);
    const gamification = new GamificationService(new GamificationRepository(service), uow);
    const seedFoods = new SeedFoodsService(new SeedFoodsRepository(service));
    mealsService = new MealsService(mealsRepo, days, gamification, seedFoods, uow);
  });

  async function seedOnboardedUser(email = 'race@example.com'): Promise<User> {
    const user = await prisma.user.create({ data: { email } });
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

  // Deterministic mechanism proof: the racer already committed today's Day (i.e.
  // it won between this tx's read and its write). The conflict-safe insert must
  // return that row without raising AND leave the enclosing tx usable — a
  // follow-up write in the same tx must still commit. The old create+catch threw
  // P2002 inside the tx, aborting it (25P02) and killing the whole meal write.
  it('a conflict-safe insert of an already-created day leaves the enclosing tx usable', async () => {
    const user = await seedOnboardedUser();
    const date = '2026-07-19';
    const winner = await prisma.day.create({
      data: { userId: user.id, localDate: date, ...budget },
    });

    const day = await uow.run(async (tx) => {
      const raced = await daysRepo.createDayIfAbsent(
        { userId: user.id, localDate: date, ...budget },
        tx,
      );
      await mealsRepo.createMeal(
        {
          userId: user.id,
          dayId: raced.id,
          localDate: date,
          clientRequestId: 'followup-crid',
          name: 'Tabbouleh',
          kcal: 120,
          proteinG: 4,
          carbG: 18,
          fatG: 5,
          source: MealSource.MANUAL,
          seedFoodId: null,
        },
        tx,
      );
      return raced;
    });

    expect(day.id).toBe(winner.id);
    // The follow-up write committed → the tx was never aborted.
    const meals = await prisma.meal.findMany({ where: { userId: user.id } });
    expect(meals).toHaveLength(1);
    expect(meals[0]?.clientRequestId).toBe('followup-crid');
    expect(await prisma.day.count({ where: { userId: user.id } })).toBe(1);
  });

  // End-to-end proof: two ensureDay-style first-writes race the same fresh day,
  // each inside its own meal-write transaction. Both must succeed, landing two
  // meals against exactly one shared Day.
  it('two concurrent first-writes both succeed with a single shared Day', async () => {
    const user = await seedOnboardedUser();
    const dtoA: CreateMealDto = {
      clientRequestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Grilled fish',
      kcal: 400,
      proteinG: 40,
      carbG: 0,
      fatG: 15,
      source: MealSource.MANUAL,
    };
    const dtoB: CreateMealDto = {
      clientRequestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      name: 'Fattoush',
      kcal: 250,
      proteinG: 6,
      carbG: 30,
      fatG: 12,
      source: MealSource.MANUAL,
    };

    const [a, b] = await Promise.all([
      mealsService.logMeal(user.id, dtoA),
      mealsService.logMeal(user.id, dtoB),
    ]);

    expect(a.created).toBe(true);
    expect(b.created).toBe(true);
    expect(await prisma.day.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.meal.count({ where: { userId: user.id } })).toBe(2);
  });
});
