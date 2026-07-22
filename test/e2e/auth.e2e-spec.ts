import { createTestApp, E2eTestApp } from '../support/e2e-app';

// E2E (real test Postgres, fakes for LLM + mail): the magic-link loop end to end.
// Covers US-01 (full login) and US-02 (single-use + resend-invalidates-prior).
// The 401 body is always `{ error: 'link_invalid' }` — never leaking which of
// missing/expired/used/invalidated occurred (rules/20).
describe('Auth magic-link (e2e)', () => {
  let harness: E2eTestApp;

  beforeAll(async () => {
    harness = await createTestApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  // Pull the raw token out of the latest captured magic-link email for `email`.
  function tokenFor(email: string): string {
    const link = harness.mail
      .magicLinks()
      .filter((sent) => sent.to === email)
      .at(-1);
    if (link === undefined) {
      throw new Error(`no magic link captured for ${email}`);
    }
    const token = new URL(link.link).searchParams.get('token');
    if (token === null) {
      throw new Error(`magic link for ${email} carried no token`);
    }
    return token;
  }

  it('logs a user in through the full request → callback loop (US-01)', async () => {
    const email = 'loop@example.com';
    const agent = harness.agent();

    const requested = await agent.post('/auth/magic-link').send({ email });
    expect(requested.status).toBe(200);
    expect(requested.body).toEqual({ sent: true });

    const token = tokenFor(email);
    const callback = await agent.get('/auth/callback').query({ token }).redirects(0);
    expect(callback.status).toBe(302);
    expect(callback.headers['set-cookie']).toBeDefined();

    // The agent now carries the session cookie — an authed route resolves the user.
    const me = await agent.get('/me');
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(email);
    expect(me.body.onboarded).toBe(false);
  });

  it('rejects a second use of the same token with 401 link_invalid (US-02)', async () => {
    const email = 'single-use@example.com';
    const agent = harness.agent();

    await agent.post('/auth/magic-link').send({ email }).expect(200);
    const token = tokenFor(email);

    const first = await agent.get('/auth/callback').query({ token }).redirects(0);
    expect(first.status).toBe(302);

    const second = await harness.agent().get('/auth/callback').query({ token }).redirects(0);
    expect(second.status).toBe(401);
    expect(second.body).toEqual({ error: 'link_invalid' });
  });

  it('invalidates the prior token when a fresh link is requested (US-02)', async () => {
    const email = 'resend@example.com';
    const agent = harness.agent();

    await agent.post('/auth/magic-link').send({ email }).expect(200);
    const firstToken = tokenFor(email);

    // The 30s resend throttle would otherwise skip re-issuing; backdate the first
    // token's createdAt past the window so the resend actually mints a new one and
    // invalidates the prior (allowed: direct Prisma writes in test code).
    await harness.prisma.magicLinkToken.updateMany({
      where: { email },
      data: { createdAt: new Date(Date.now() - 60_000) },
    });

    await agent.post('/auth/magic-link').send({ email }).expect(200);
    const secondToken = tokenFor(email);
    expect(secondToken).not.toBe(firstToken);

    // The old link is now dead.
    const stale = await harness
      .agent()
      .get('/auth/callback')
      .query({ token: firstToken })
      .redirects(0);
    expect(stale.status).toBe(401);
    expect(stale.body).toEqual({ error: 'link_invalid' });

    // The new link still works.
    const fresh = await harness
      .agent()
      .get('/auth/callback')
      .query({ token: secondToken })
      .redirects(0);
    expect(fresh.status).toBe(302);
  });
});
