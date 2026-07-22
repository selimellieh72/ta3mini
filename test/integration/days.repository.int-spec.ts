import { PrismaClient, User } from '@prisma/client';
import { DaysRepository } from '../../src/days/days.repository';
import { PrismaService } from '../../src/prisma/prisma.service';
import { resetDb } from '../support/test-db';

// Repository tier: runs against the real dev Postgres (rules/40). Proves the
// (userId, localDate) unique key fires on a duplicate day and that
// updateDayBudget mutates exactly the target row (rules/10 #2 — past days stay
// frozen).
describe('DaysRepository (integration)', () => {
  let prisma: PrismaClient;
  let repo: DaysRepository;

  const budget = { budgetKcal: 2100, proteinTargetG: 150, carbTargetG: 210, fatTargetG: 70 };

  beforeAll(() => {
    prisma = new PrismaClient();
    repo = new DaysRepository(prisma as PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
  });

  function seedUser(email = 'day@example.com'): Promise<User> {
    return prisma.user.create({ data: { email } });
  }

  it('creates a Day row and finds it by (userId, localDate)', async () => {
    const user = await seedUser();

    const day = await repo.createDay({ userId: user.id, localDate: '2026-07-19', ...budget });
    expect(day.budgetKcal).toBe(2100);

    const found = await repo.findDay(user.id, '2026-07-19');
    expect(found?.id).toBe(day.id);
  });

  it('rejects a duplicate (userId, localDate) with a P2002 unique violation', async () => {
    const user = await seedUser();
    await repo.createDay({ userId: user.id, localDate: '2026-07-19', ...budget });

    await expect(
      repo.createDay({ userId: user.id, localDate: '2026-07-19', ...budget }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('createDayIfAbsent is conflict-safe: a duplicate returns the winner without raising (F5)', async () => {
    const user = await seedUser();
    const winner = await repo.createDayIfAbsent({
      userId: user.id,
      localDate: '2026-07-19',
      ...budget,
    });

    // INSERT .. ON CONFLICT DO NOTHING — never throws P2002 (unlike createDay).
    const raced = await repo.createDayIfAbsent({
      userId: user.id,
      localDate: '2026-07-19',
      budgetKcal: 1234,
      proteinTargetG: 99,
      carbTargetG: 88,
      fatTargetG: 77,
    });

    expect(raced.id).toBe(winner.id);
    // The loser's payload is discarded — the first write's budget stands frozen.
    expect(raced.budgetKcal).toBe(2100);
    expect(await prisma.day.count({ where: { userId: user.id } })).toBe(1);
  });

  it('updateDayBudget touches only the target row (past day stays frozen)', async () => {
    const user = await seedUser();
    const today = await repo.createDay({ userId: user.id, localDate: '2026-07-19', ...budget });
    const yesterday = await repo.createDay({
      userId: user.id,
      localDate: '2026-07-18',
      ...budget,
    });

    const newBudget = { budgetKcal: 1800, proteinTargetG: 140, carbTargetG: 160, fatTargetG: 60 };
    const updated = await repo.updateDayBudget(today.id, newBudget);
    expect(updated.budgetKcal).toBe(1800);

    const untouched = await repo.findDay(user.id, '2026-07-18');
    expect(untouched?.id).toBe(yesterday.id);
    expect(untouched?.budgetKcal).toBe(2100);
    expect(untouched?.proteinTargetG).toBe(150);
  });
});
