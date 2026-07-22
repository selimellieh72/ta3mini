import { EmailKind } from '@prisma/client';
import { RemindersCron } from '../../src/notifications/reminders.cron';
import { SentReminder } from '../fakes/fake-mail.service';
import { createTestApp, E2eTestApp } from '../support/e2e-app';

// E2E (real test Postgres, fakes for LLM + mail): notification prefs + the
// reminder cron (US-14/15). The cron's decision derives "now" from the argument
// to dispatch(now) (its unit-test seam, reminders.cron.spec.ts), so we drive time
// by calling the RemindersCron provider directly with a fixed clock. All fixed
// clocks land on 2026-07-18 so a user's real-time lastActiveAt (stamped by the
// ActivityInterceptor during login) never falls inside that day's window.
describe('Notifications (e2e)', () => {
  let harness: E2eTestApp;

  // 2026-07-18 is EEST (UTC+3) in Beirut, matching reminders.cron.spec.ts.
  const NOW_13 = new Date('2026-07-18T10:00:00Z'); // 13:00 Asia/Beirut
  const NOW_20 = new Date('2026-07-18T17:00:00Z'); // 20:00 Asia/Beirut
  const ACTIVE_WITHIN = new Date('2026-07-18T09:00:00Z'); // 12:00 Beirut — same local day

  beforeAll(async () => {
    harness = await createTestApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  // Create a user + reminder pref straight through Prisma so lastActiveAt is fully
  // deterministic (no ActivityInterceptor stamp to race). Defaults mirror the
  // schema: reminderHours [13,20], cap 2, enabled, not unsubscribed.
  async function seedReminderUser(opts: {
    email: string;
    reminderHours?: number[];
    cap?: number;
    lastActiveAt?: Date | null;
  }): Promise<string> {
    const user = await harness.prisma.user.create({
      data: {
        email: opts.email,
        timezone: 'Asia/Beirut',
        lastActiveAt: opts.lastActiveAt ?? null,
      },
    });
    await harness.prisma.notificationPref.create({
      data: {
        userId: user.id,
        unsubToken: `unsub-${opts.email}`,
        ...(opts.reminderHours ? { reminderHours: opts.reminderHours } : {}),
        ...(opts.cap !== undefined ? { reminderCapPerDay: opts.cap } : {}),
      },
    });
    return user.id;
  }

  function remindersTo(email: string): SentReminder[] {
    return harness.mail.reminders().filter((reminder) => reminder.to === email);
  }

  function cron(): RemindersCron {
    return harness.app.get(RemindersCron, { strict: false });
  }

  it('GET /notifications/prefs lazily provisions defaults', async () => {
    const agent = await harness.login('notif-lazy@example.com');
    const user = await harness.prisma.user.findUniqueOrThrow({
      where: { email: 'notif-lazy@example.com' },
    });
    // login() already minted a pref; drop it so GET exercises the lazy-create path.
    await harness.prisma.notificationPref.delete({ where: { userId: user.id } });

    const res = await agent.get('/notifications/prefs').expect(200);
    expect(res.body).toEqual({
      reminderEnabled: true,
      reminderHours: [13, 20],
      reminderCapPerDay: 2,
      weeklyEnabled: true,
      unsubscribed: false,
    });

    const pref = await harness.prisma.notificationPref.findUnique({ where: { userId: user.id } });
    expect(pref).not.toBeNull();
  });

  it('PATCH /notifications/prefs updates hours, cap, and the weekly toggle', async () => {
    const agent = await harness.login('notif-patch@example.com');

    const patched = await agent
      .patch('/notifications/prefs')
      .send({ reminderHours: [9], reminderCapPerDay: 1, weeklyEnabled: false })
      .expect(200);
    expect(patched.body.reminderHours).toEqual([9]);
    expect(patched.body.reminderCapPerDay).toBe(1);
    expect(patched.body.weeklyEnabled).toBe(false);
    expect(patched.body.reminderEnabled).toBe(true); // untouched by the partial PATCH

    const reread = await agent.get('/notifications/prefs').expect(200);
    expect(reread.body.reminderHours).toEqual([9]);
    expect(reread.body.reminderCapPerDay).toBe(1);
    expect(reread.body.weeklyEnabled).toBe(false);
  });

  it('GET /notifications/unsubscribe opts out via the stable token and is idempotent (US-15)', async () => {
    await harness.login('notif-unsub@example.com');
    const user = await harness.prisma.user.findUniqueOrThrow({
      where: { email: 'notif-unsub@example.com' },
    });
    const pref = await harness.prisma.notificationPref.findUniqueOrThrow({
      where: { userId: user.id },
    });

    const first = await harness
      .agent()
      .get('/notifications/unsubscribe')
      .query({ token: pref.unsubToken })
      .expect(200);
    expect(first.body.unsubscribed).toBe(true);

    const afterFirst = await harness.prisma.notificationPref.findUniqueOrThrow({
      where: { userId: user.id },
    });
    expect(afterFirst.unsubscribedAt).not.toBeNull();

    // A second click is a no-op — the original opt-out timestamp is preserved.
    await harness
      .agent()
      .get('/notifications/unsubscribe')
      .query({ token: pref.unsubToken })
      .expect(200);
    const afterSecond = await harness.prisma.notificationPref.findUniqueOrThrow({
      where: { userId: user.id },
    });
    expect(afterSecond.unsubscribedAt!.getTime()).toBe(afterFirst.unsubscribedAt!.getTime());

    // Unknown token → 404 (rules/20: don't confirm existence).
    await harness
      .agent()
      .get('/notifications/unsubscribe')
      .query({ token: 'not-a-real-token' })
      .expect(404);
  });

  it('fires a due reminder once and its AUTO_LOGIN link logs the user in (US-14, D13)', async () => {
    const email = 'notif-due@example.com';
    const userId = await seedReminderUser({ email }); // defaults: hours [13,20], cap 2, inactive

    await cron().dispatch(NOW_13);

    const afterFirst = await harness.prisma.sentEmail.findMany({
      where: { userId, kind: EmailKind.REMINDER },
    });
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0]!.localDate).toBe('2026-07-18');
    expect(afterFirst[0]!.localHour).toBe(13);
    expect(remindersTo(email)).toHaveLength(1);

    // Same slot, another tick → the reservation row makes it a no-op (D13).
    await cron().dispatch(NOW_13);
    const afterSecond = await harness.prisma.sentEmail.findMany({
      where: { userId, kind: EmailKind.REMINDER },
    });
    expect(afterSecond).toHaveLength(1);
    expect(remindersTo(email)).toHaveLength(1);

    // The reminder deep link is an AUTO_LOGIN magic link that signs the user in.
    const link = remindersTo(email).at(-1)?.link;
    if (link === undefined) {
      throw new Error('expected a captured reminder email');
    }
    const token = new URL(link).searchParams.get('token');
    if (token === null) {
      throw new Error('reminder link carried no token');
    }
    const client = harness.agent();
    await client.get('/auth/callback').query({ token }).redirects(0).expect(302);
    const me = await client.get('/me').expect(200);
    expect(me.body.email).toBe(email);
  });

  it('suppresses a due slot once the per-day cap is reached (US-14)', async () => {
    const email = 'notif-cap@example.com';
    const userId = await seedReminderUser({ email, cap: 1 }); // hours [13,20], cap 1

    await cron().dispatch(NOW_13); // fires slot 13 → the day's single allowance is spent
    await cron().dispatch(NOW_20); // slot 20 is due, but the cap blocks it

    const sent = await harness.prisma.sentEmail.findMany({
      where: { userId, kind: EmailKind.REMINDER },
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.localHour).toBe(13);
    expect(remindersTo(email)).toHaveLength(1);
  });

  it('cancels the day’s nudges when the user was already active today (US-14, D5)', async () => {
    const email = 'notif-active@example.com';
    const userId = await seedReminderUser({ email, lastActiveAt: ACTIVE_WITHIN });

    await cron().dispatch(NOW_13);

    const sent = await harness.prisma.sentEmail.findMany({
      where: { userId, kind: EmailKind.REMINDER },
    });
    expect(sent).toHaveLength(0);
    expect(remindersTo(email)).toHaveLength(0);
  });
});
