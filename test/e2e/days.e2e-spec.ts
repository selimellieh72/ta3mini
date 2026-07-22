import { createTestApp, E2eTestApp, TestAgent } from '../support/e2e-app';

// E2E (real test Postgres, fakes for LLM + mail): GET /days history pagination
// (US-12). Days are seeded directly via Prisma (allowed in tests) so the read
// path is exercised over a known, larger-than-one-page dataset. Asserts page
// size, newest-first order, per-day frozen budgets, the nextBefore cursor, and
// the limit>30 → 400 guard (rules/20).
describe('Days history (e2e)', () => {
  let harness: E2eTestApp;

  const TOTAL_DAYS = 35;
  const PAGE = 30;

  // Consecutive 'YYYY-MM-DD' dates d0 (oldest) … d34 (newest), each with a
  // distinct budget so we can prove every day carries its own frozen snapshot.
  const dates: string[] = Array.from({ length: TOTAL_DAYS }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i));
    return date.toISOString().slice(0, 10);
  });
  const budgetFor = (localDate: string): number => 2000 + dates.indexOf(localDate);

  beforeAll(async () => {
    harness = await createTestApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  let agent: TestAgent;

  beforeEach(async () => {
    await harness.reset();
    agent = await harness.login('days@example.com');
    const user = await harness.prisma.user.findUniqueOrThrow({
      where: { email: 'days@example.com' },
    });
    await harness.prisma.day.createMany({
      data: dates.map((localDate) => ({
        userId: user.id,
        localDate,
        budgetKcal: budgetFor(localDate),
        proteinTargetG: 150,
        carbTargetG: 210,
        fatTargetG: 70,
      })),
    });
  });

  it('returns one page newest-first, capped at the default limit, with a cursor', async () => {
    const res = await agent.get('/days').expect(200);

    expect(res.body.days).toHaveLength(PAGE);

    const returned = res.body.days.map((day: { localDate: string }) => day.localDate);
    const expected = [...dates].reverse().slice(0, PAGE);
    expect(returned).toEqual(expected);

    // Strictly descending order.
    for (let i = 1; i < returned.length; i++) {
      expect(returned[i] < returned[i - 1]).toBe(true);
    }

    // Each day carries its own frozen budget snapshot (rules/10 #2).
    for (const day of res.body.days) {
      expect(day.budgetKcal).toBe(budgetFor(day.localDate));
    }

    // Full page → cursor is the oldest localDate in this page.
    expect(res.body.nextBefore).toBe(expected[PAGE - 1]);
  });

  it('walks the next page via the nextBefore cursor and ends with null', async () => {
    const page1 = await agent.get('/days').expect(200);
    const cursor = page1.body.nextBefore;

    const page2 = await agent.get('/days').query({ before: cursor }).expect(200);
    expect(page2.body.days).toHaveLength(TOTAL_DAYS - PAGE);

    const returned = page2.body.days.map((day: { localDate: string }) => day.localDate);
    const expected = [...dates].reverse().slice(PAGE);
    expect(returned).toEqual(expected);

    // Every returned day is strictly before the cursor (exclusive).
    for (const localDate of returned) {
      expect(localDate < cursor).toBe(true);
    }

    // Short page → last page → no further cursor.
    expect(page2.body.nextBefore).toBeNull();
  });

  it('honours an in-range limit', async () => {
    const res = await agent.get('/days').query({ limit: 10 }).expect(200);
    expect(res.body.days).toHaveLength(10);
    expect(res.body.nextBefore).toBe([...dates].reverse()[9]);
  });

  it('rejects a limit above 30 with 400 (rules/20)', async () => {
    await agent.get('/days').query({ limit: 31 }).expect(400);
  });

  it("carries each day's live meals, oldest-first, excluding soft-deleted ones (US-11)", async () => {
    const user = await harness.prisma.user.findUniqueOrThrow({
      where: { email: 'days@example.com' },
    });
    // Newest day is on page 1; attach two live meals + one soft-deleted meal.
    const targetDate = dates[TOTAL_DAYS - 1];
    if (targetDate === undefined) {
      throw new Error('test setup: no target date');
    }
    const day = await harness.prisma.day.findUniqueOrThrow({
      where: { userId_localDate: { userId: user.id, localDate: targetDate } },
    });
    const base = {
      userId: user.id,
      dayId: day.id,
      localDate: targetDate,
      proteinG: 15,
      carbG: 20,
      fatG: 12,
    };
    await harness.prisma.meal.createMany({
      data: [
        {
          ...base,
          clientRequestId: 'e2e-meal-1',
          name: 'Kibbeh',
          kcal: 300,
          source: 'SEED',
          loggedAt: new Date('2026-02-04T09:00:00.000Z'),
        },
        {
          ...base,
          clientRequestId: 'e2e-meal-2',
          name: 'Manakish',
          kcal: 400,
          source: 'MANUAL',
          loggedAt: new Date('2026-02-04T12:00:00.000Z'),
        },
        {
          ...base,
          clientRequestId: 'e2e-meal-3',
          name: 'Ghost meal',
          kcal: 999,
          source: 'LLM',
          loggedAt: new Date('2026-02-04T18:00:00.000Z'),
          deletedAt: new Date(),
        },
      ],
    });

    const res = await agent.get('/days').expect(200);
    const dayItem = res.body.days.find((d: { localDate: string }) => d.localDate === targetDate);

    const names = dayItem.meals.map((meal: { name: string }) => meal.name);
    // soft-deleted meal excluded (rules/10 #11); live meals oldest-first.
    expect(names).toEqual(['Kibbeh', 'Manakish']);

    // Each meal carries the relog-able wire shape (id, macros, source, loggedAt).
    expect(dayItem.meals[0]).toEqual({
      id: expect.any(String),
      name: 'Kibbeh',
      kcal: 300,
      proteinG: 15,
      carbG: 20,
      fatG: 12,
      source: 'SEED',
      loggedAt: '2026-02-04T09:00:00.000Z',
    });

    // A day with no meals still carries an empty array.
    const emptyDay = res.body.days.find((d: { localDate: string }) => d.localDate !== targetDate);
    expect(emptyDay.meals).toEqual([]);
  });
});
