import { FakeLlmClient } from '../fakes/fake-llm.client';
import { createTestApp, E2eTestApp } from '../support/e2e-app';

// E2E (real test Postgres, fake LLM): the /health contract (US-13, D7, §5). The
// DB alone governs overall status; the model's reachability is reported as a
// non-blocking `llm.status` detail. /health is @Public — no auth needed.
describe('Health (e2e)', () => {
  let harness: E2eTestApp;

  beforeAll(async () => {
    harness = await createTestApp({ llm: new FakeLlmClient([], false) });
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  it('returns 200 with llm.status "down" when the LLM ping fails (US-13)', async () => {
    harness.llm.setPing(false);

    const res = await harness.agent().get('/health').expect(200);

    expect(res.body.status).toBe('ok'); // DB reachable → overall ok, even with the model down
    expect(res.body.llm).toEqual({ status: 'down' });
  });

  it('returns 200 with llm.status "up" when the model is reachable', async () => {
    harness.llm.setPing(true);

    const res = await harness.agent().get('/health').expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.llm).toEqual({ status: 'up' });
  });
});
