import { randomUUID } from 'node:crypto';
import { createTestApp, E2eTestApp, TestAgent } from '../support/e2e-app';

// E2E (real test Postgres, fakes for LLM + mail): meal writes through the full
// HTTP stack, verified against the GET /home composite. Covers idempotent
// double-submit (D9), soft delete keeping XP (US-10, D17), and verbatim relog
// (US-11, D18). A name that matches no seed food keeps source MANUAL — the seed
// table is empty after each reset, so macros are never overridden here.
describe('Meals (e2e)', () => {
  let harness: E2eTestApp;

  // Neither a seed food name nor an alias, so the save-time seed match is a miss.
  const MEAL = { name: 'Test plate 9000', kcal: 500, proteinG: 40, carbG: 30, fatG: 20 };

  beforeAll(async () => {
    harness = await createTestApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  async function xpTotal(agent: TestAgent): Promise<number> {
    const home = await agent.get('/home').expect(200);
    return home.body.user.xpTotal;
  }

  it('double-submits with one clientRequestId → one meal, XP granted once (D9)', async () => {
    const agent = await harness.onboard('meals-idem@example.com');
    const clientRequestId = randomUUID();

    const first = await agent.post('/meals').send({ ...MEAL, clientRequestId });
    expect(first.status).toBe(201);
    expect(first.body.xpGranted).toBeGreaterThan(0);

    const replay = await agent.post('/meals').send({ ...MEAL, clientRequestId });
    expect(replay.status).toBe(200);
    expect(replay.body.meal.id).toBe(first.body.meal.id);
    expect(replay.body.xpGranted).toBe(0);

    const home = await agent.get('/home').expect(200);
    expect(home.body.meals).toHaveLength(1);
    expect(home.body.meals[0].id).toBe(first.body.meal.id);
    // XP reflects exactly the single grant — the replay added nothing.
    expect(home.body.user.xpTotal).toBe(first.body.xpGranted);
  });

  it('soft-deletes a meal from /home while keeping granted XP (US-10, D17)', async () => {
    const agent = await harness.onboard('meals-delete@example.com');
    const clientRequestId = randomUUID();

    const created = await agent
      .post('/meals')
      .send({ ...MEAL, clientRequestId })
      .expect(201);
    const mealId = created.body.meal.id;
    const xpBefore = await xpTotal(agent);
    expect(xpBefore).toBe(created.body.xpGranted);

    const deleted = await agent.delete(`/meals/${mealId}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ deleted: true });

    const home = await agent.get('/home').expect(200);
    expect(home.body.meals).toHaveLength(0);
    // XP is never deducted — the delete leaves the total untouched (D17).
    expect(home.body.user.xpTotal).toBe(xpBefore);
  });

  it('relogs a meal to today, copying its macros verbatim (US-11, D18)', async () => {
    const agent = await harness.onboard('meals-relog@example.com');

    const original = await agent
      .post('/meals')
      .send({ ...MEAL, clientRequestId: randomUUID() })
      .expect(201);

    const relogged = await agent
      .post(`/meals/${original.body.meal.id}/relog`)
      .send({ clientRequestId: randomUUID() });
    expect(relogged.status).toBe(201);

    // Macros copied exactly; it's a distinct row (new id).
    const src = original.body.meal;
    const copy = relogged.body.meal;
    expect(copy.id).not.toBe(src.id);
    expect(copy.name).toBe(src.name);
    expect(copy.kcal).toBe(src.kcal);
    expect(copy.proteinG).toBe(src.proteinG);
    expect(copy.carbG).toBe(src.carbG);
    expect(copy.fatG).toBe(src.fatG);

    const home = await agent.get('/home').expect(200);
    expect(home.body.meals).toHaveLength(2);
  });
});
