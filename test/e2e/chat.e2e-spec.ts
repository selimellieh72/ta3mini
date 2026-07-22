import { randomUUID } from 'node:crypto';
import { FakeLlmClient } from '../fakes/fake-llm.client';
import { createTestApp } from '../support/e2e-app';

// E2E (real test Postgres, scripted LLM fake + mail fake): the full chat turn —
// a scripted model action → the resolved proposal → confirm via POST /meals →
// the GET /home composite. Also covers clarify-once (D15) and the ≤10 thread
// window (US-06). Each test boots its own app with its own LLM script, since
// FakeLlmClient drains its queue as turns fire.
describe('Chat (e2e)', () => {
  it('overrides model macros with a seed match, confirms as SEED, and shows on /home (US-05)', async () => {
    const llm = new FakeLlmClient([
      {
        json: {
          action: 'log_meal',
          assistant_text: 'Logging your shawarma sandwich.',
          // Deliberately wrong macros: the seed row must win over the model.
          meal: { name: 'shawarma sandwich', kcal: 999, protein_g: 1, carb_g: 1, fat_g: 1 },
        },
      },
    ]);
    const harness = await createTestApp({ llm });
    try {
      await harness.reset();
      // Seed the Lebanon dish (empty table after reset) so both the proposal-time
      // and the save-time re-match override the model numbers (US-05, D10).
      await harness.prisma.seedFood.create({
        data: {
          name: 'shawarma sandwich',
          aliases: ['shawarma', 'chicken shawarma'],
          kcal: 610,
          proteinG: 28,
          carbG: 52,
          fatG: 30,
          servingDesc: '1 sandwich (~250g)',
        },
      });
      const agent = await harness.onboard('chat-seed@example.com');

      const chat = await agent
        .post('/chat/messages')
        .send({ text: 'I had a shawarma sandwich' })
        .expect(201);

      // The proposal shows the SEED macros, not the model's (rules/30 #3).
      expect(chat.body.action.action).toBe('log_meal');
      expect(chat.body.action.meal.name).toBe('shawarma sandwich');
      expect(chat.body.action.meal.kcal).toBe(610);
      expect(chat.body.action.meal.protein_g).toBe(28);

      // The persisted assistant turn records the seed match in its actionData.
      const assistantTurn = chat.body.thread.at(-1);
      expect(assistantTurn.role).toBe('ASSISTANT');
      expect(assistantTurn.actionType).toBe('LOG_MEAL');
      expect(assistantTurn.actionData.seedMatched).toBe(true);

      // Confirm the proposal → MealsService re-matches the seed at save (D10),
      // so a tampered/stale confirm still lands as SEED.
      const proposal = chat.body.action.meal;
      const confirmed = await agent
        .post('/meals')
        .send({
          clientRequestId: randomUUID(),
          name: proposal.name,
          kcal: proposal.kcal,
          proteinG: proposal.protein_g,
          carbG: proposal.carb_g,
          fatG: proposal.fat_g,
          source: 'LLM',
        })
        .expect(201);
      expect(confirmed.body.meal.source).toBe('SEED');
      expect(confirmed.body.meal.kcal).toBe(610);
      expect(confirmed.body.meal.seedFoodId).not.toBeNull();

      const home = await agent.get('/home').expect(200);
      expect(home.body.today.consumedKcal).toBe(610);
      expect(home.body.meals).toHaveLength(1);
      expect(home.body.meals[0].name).toBe('shawarma sandwich');
      // The chat turn (user + assistant) shows in today's thread.
      const contents = home.body.thread.map((m: { content: string }) => m.content);
      expect(home.body.thread.length).toBeGreaterThanOrEqual(2);
      expect(contents).toContain('I had a shawarma sandwich');
    } finally {
      await harness.close();
    }
  });

  it('converts a second consecutive clarify into a log_meal from its fallback (D15)', async () => {
    const clarify = {
      json: {
        action: 'clarify',
        assistant_text: 'Was that fried or baked?',
        question: 'Fried or baked?',
        // The required best-guess payload — what makes clarify-once satisfiable.
        fallback_meal: { name: 'homemade stew', kcal: 450, protein_g: 25, carb_g: 30, fat_g: 20 },
      },
    };
    const llm = new FakeLlmClient([clarify, clarify]);
    const harness = await createTestApp({ llm });
    try {
      await harness.reset();
      const agent = await harness.onboard('chat-clarify@example.com');

      const first = await agent
        .post('/chat/messages')
        .send({ text: 'I ate some kibbeh' })
        .expect(201);
      expect(first.body.action.action).toBe('clarify');
      expect(first.body.action.question).toBe('Fried or baked?');

      // Second clarify in a row → code converts it to a log_meal proposal built
      // from fallback_meal (D15). 'homemade stew' is no seed, so macros stand.
      const second = await agent
        .post('/chat/messages')
        .send({ text: 'not sure honestly' })
        .expect(201);
      expect(second.body.action.action).toBe('log_meal');
      expect(second.body.action.meal.name).toBe('homemade stew');
      expect(second.body.action.meal.kcal).toBe(450);
    } finally {
      await harness.close();
    }
  });

  it('GET /chat/thread returns at most the last 10 of today’s messages (US-06)', async () => {
    const logMeal = {
      json: {
        action: 'log_meal',
        assistant_text: 'Logged.',
        meal: { name: 'oatmeal bowl', kcal: 200, protein_g: 6, carb_g: 34, fat_g: 4 },
      },
    };
    const llm = new FakeLlmClient(Array.from({ length: 6 }, () => logMeal));
    const harness = await createTestApp({ llm });
    try {
      await harness.reset();
      const agent = await harness.onboard('chat-thread@example.com');

      // 6 turns → 12 persisted messages (a user + an assistant reply each).
      for (let i = 0; i < 6; i++) {
        await agent
          .post('/chat/messages')
          .send({ text: `meal ${i}` })
          .expect(201);
      }

      const res = await agent.get('/chat/thread').expect(200);
      expect(res.body.thread).toHaveLength(10);
      const contents = res.body.thread.map((m: { content: string }) => m.content);
      // The newest turn survives the window; the oldest is trimmed out.
      expect(contents).toContain('meal 5');
      expect(contents).not.toContain('meal 0');
    } finally {
      await harness.close();
    }
  });
});
