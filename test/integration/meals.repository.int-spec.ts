import { MealSource, PrismaClient, User } from '@prisma/client';
import { MealsRepository } from '../../src/meals/meals.repository';
import { PrismaService } from '../../src/prisma/prisma.service';
import { resetDb } from '../support/test-db';

// Repository tier: runs against the real dev Postgres (rules/40). Proves the
// (userId, clientRequestId) idempotency key (D9) and that soft-deleted meals
// (D17) drop out of reads while still occupying their idempotency slot.
describe('MealsRepository (integration)', () => {
  let prisma: PrismaClient;
  let repo: MealsRepository;

  const budget = { budgetKcal: 2100, proteinTargetG: 150, carbTargetG: 210, fatTargetG: 70 };

  beforeAll(() => {
    prisma = new PrismaClient();
    repo = new MealsRepository(prisma as PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
  });

  async function seedUserAndDay(localDate = '2026-07-19'): Promise<{ user: User; dayId: string }> {
    const user = await prisma.user.create({ data: { email: `meal-${localDate}@example.com` } });
    const day = await prisma.day.create({ data: { userId: user.id, localDate, ...budget } });
    return { user, dayId: day.id };
  }

  function mealData(
    userId: string,
    dayId: string,
    clientRequestId: string,
    localDate = '2026-07-19',
  ) {
    return {
      userId,
      dayId,
      localDate,
      clientRequestId,
      name: 'Shawarma sandwich',
      kcal: 610,
      proteinG: 28,
      carbG: 52,
      fatG: 30,
      source: MealSource.MANUAL,
      seedFoodId: null,
    };
  }

  it('enforces the (userId, clientRequestId) unique constraint (D9)', async () => {
    const { user, dayId } = await seedUserAndDay();
    await repo.createMeal(mealData(user.id, dayId, 'req-1'));

    await expect(repo.createMeal(mealData(user.id, dayId, 'req-1'))).rejects.toMatchObject({
      code: 'P2002',
    });

    const found = await repo.findByClientRequestId(user.id, 'req-1');
    expect(found?.name).toBe('Shawarma sandwich');
  });

  it('finds a soft-deleted meal by clientRequestId but hides it from day/owned reads (D17)', async () => {
    const { user, dayId } = await seedUserAndDay();
    const meal = await repo.createMeal(mealData(user.id, dayId, 'req-1'));

    const deleted = await repo.softDelete(user.id, meal.id, new Date());
    expect(deleted).toBe(true);

    // Idempotency lookup still returns it (never resurrected).
    expect((await repo.findByClientRequestId(user.id, 'req-1'))?.id).toBe(meal.id);
    // Live reads filter it out.
    expect(await repo.findOwnedMeal(user.id, meal.id)).toBeNull();
    expect(await repo.listForDay(user.id, '2026-07-19')).toHaveLength(0);
  });

  it('softDelete is a no-op for a foreign or already-deleted meal', async () => {
    const { user, dayId } = await seedUserAndDay();
    const meal = await repo.createMeal(mealData(user.id, dayId, 'req-1'));

    const other = await prisma.user.create({ data: { email: 'other@example.com' } });
    expect(await repo.softDelete(other.id, meal.id, new Date())).toBe(false);

    expect(await repo.softDelete(user.id, meal.id, new Date())).toBe(true);
    expect(await repo.softDelete(user.id, meal.id, new Date())).toBe(false);
  });

  it('listForDay returns only the local day, oldest-first', async () => {
    const { user, dayId } = await seedUserAndDay();
    const first = await repo.createMeal(mealData(user.id, dayId, 'req-1'));
    const second = await repo.createMeal(mealData(user.id, dayId, 'req-2'));

    const yesterday = await prisma.day.create({
      data: { userId: user.id, localDate: '2026-07-18', ...budget },
    });
    await repo.createMeal(mealData(user.id, yesterday.id, 'req-3', '2026-07-18'));

    const today = await repo.listForDay(user.id, '2026-07-19');
    expect(today.map((m) => m.id)).toEqual([first.id, second.id]);
  });
});
