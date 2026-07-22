import { FakeLlmClient } from '../fakes/fake-llm.client';
import { createTestApp, E2eTestApp } from '../support/e2e-app';

// E2E (real test Postgres, fakes for LLM + mail): the US-13 hard invariant. With
// the default unscripted FakeLlmClient every complete() rejects — the model is
// "down". LLM-backed routes must 503 `llm_unavailable`, while the DB-only routes
// (/home, /days) must keep returning 200 (rules/00, rules/20, D14).
describe('LLM down (e2e)', () => {
  let harness: E2eTestApp;

  beforeAll(async () => {
    // No `llm` option → empty-script FakeLlmClient → every complete() throws.
    harness = await createTestApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  it('503s the LLM routes while /home and /days stay 200 (US-13)', async () => {
    const agent = await harness.onboard('llm-down@example.com');

    // Chat needs the model → 503 with the exact retryable contract (D14).
    const chat = await agent.post('/chat/messages').send({ text: 'I had a shawarma' });
    expect(chat.status).toBe(503);
    expect(chat.body).toEqual({ error: 'llm_unavailable', retryable: true });

    // An uncached daily suggestion must call the model → same 503.
    const suggestion = await agent.get('/suggestions/daily');
    expect(suggestion.status).toBe(503);
    expect(suggestion.body).toEqual({ error: 'llm_unavailable', retryable: true });

    // The hard invariant: /home never 503s on a dead model — the card degrades
    // to null and the rest of the composite still loads (rules/00, §5). It is also
    // DB-only (rules/20): the request must make ZERO LLM calls, so the call count
    // is unchanged across it.
    const callsBeforeHome = harness.llm.calls.length;
    const home = await agent.get('/home').expect(200);
    expect(harness.llm.calls.length).toBe(callsBeforeHome);
    expect(home.body.dailySuggestion).toBeNull();
    expect(Array.isArray(home.body.meals)).toBe(true);
    expect(home.body.today.budgetKcal).toBeGreaterThan(0);

    // Day history is pure DB — unaffected by the model.
    const days = await agent.get('/days').expect(200);
    expect(Array.isArray(days.body.days)).toBe(true);
  });
});

// The flip side of the invariant: once GET /suggestions/daily has generated and
// cached a card (scripted model), GET /home serves that cached card with ZERO
// further LLM calls — home reads the cache, never the model (rules/20, §7).
describe('daily suggestion caching (e2e)', () => {
  let harness: E2eTestApp;

  const generatedCard = {
    text: 'You have room for a light dinner.',
    meal: { name: 'Grilled chicken with fattoush', kcal: 520 },
  };

  beforeAll(async () => {
    harness = await createTestApp({ llm: new FakeLlmClient([{ json: generatedCard }]) });
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  it('GET /home serves the card cached by a prior GET /suggestions/daily, no extra LLM call', async () => {
    const agent = await harness.onboard('suggestion-cache@example.com');

    // One generation → one LLM call, card cached for today.
    const suggestion = await agent.get('/suggestions/daily').expect(200);
    expect(suggestion.body).toEqual(generatedCard);
    expect(harness.llm.calls).toHaveLength(1);

    // /home reads the cache: same card, zero additional LLM calls.
    const callsBeforeHome = harness.llm.calls.length;
    const home = await agent.get('/home').expect(200);
    expect(harness.llm.calls.length).toBe(callsBeforeHome);
    expect(home.body.dailySuggestion).toEqual(generatedCard);
  });
});
