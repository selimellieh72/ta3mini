import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ActivityLevel, GoalPace, PrismaClient, Sex } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { LLM_CLIENT } from '../../src/llm/llm.types';
import { MailService } from '../../src/mail/mail.service';
import { FakeLlmClient } from '../fakes/fake-llm.client';
import { FakeMailService } from '../fakes/fake-mail.service';
import { prepareTestDatabase, resetDb } from './test-db';

// The reusable e2e boot harness (docs/ARCHITECTURE.md §9). Boots the real
// AppModule against the test Postgres with the two seams (LLM + mail) swapped for
// their in-memory fakes, replicating src/main.ts's global pipes/filters exactly.
// Follow-up e2e suites (chat / llm-down / notifications) build on these exports.

/** A supertest agent with a persistent cookie jar — carries the session cookie. */
export type TestAgent = ReturnType<typeof request.agent>;

/** POST /onboarding body (mirrors OnboardingDto): the quiz answers for a budget. */
export interface OnboardingBody {
  age: number;
  sex: Sex;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goalPace: GoalPace;
}

/** A sane default onboarding payload; matches the Mifflin fixtures used elsewhere. */
export const DEFAULT_ONBOARDING: OnboardingBody = {
  age: 28,
  sex: Sex.MALE,
  heightCm: 175,
  weightKg: 72,
  activity: ActivityLevel.MODERATE,
  goalPace: GoalPace.MILD,
};

/** Options for {@link createTestApp}: inject pre-built fakes for scripted suites. */
export interface CreateTestAppOptions {
  /**
   * LLM fake to bind to LLM_CLIENT. Defaults to an empty-script FakeLlmClient —
   * every `complete()` then rejects with LlmUnavailableError (the "LLM down"
   * baseline; GET /home still returns 200 with a null suggestion card). Chat /
   * suggestion suites pass a scripted FakeLlmClient here.
   */
  llm?: FakeLlmClient;
  /** Mail fake to bind to MailService. Defaults to a fresh FakeMailService. */
  mail?: FakeMailService;
}

/** A booted test app plus its fakes, DB client, and auth/reset helpers. */
export interface E2eTestApp {
  /** The initialized Nest app; use `app.getHttpServer()` with supertest. */
  app: INestApplication;
  /** A standalone Prisma client for direct row seeding + assertions in tests. */
  prisma: PrismaClient;
  /** The bound LLM fake (records `calls`; script it via {@link CreateTestAppOptions}). */
  llm: FakeLlmClient;
  /** The bound mail fake; read captured mail via `mail.magicLinks()` etc. */
  mail: FakeMailService;
  /** Truncate every app table (test-db `resetDb`). Call in `beforeEach`. */
  reset(): Promise<void>;
  /** Close the Nest app and disconnect the standalone Prisma client. Call in `afterAll`. */
  close(): Promise<void>;
  /** A fresh, unauthenticated supertest agent bound to this app. */
  agent(): TestAgent;
  /**
   * Full magic-link login for `email`: request a link, pull it from the mail
   * fake, consume it via GET /auth/callback, and return the now-authenticated
   * agent (session cookie in its jar). The user is upserted but NOT onboarded.
   */
  login(email: string): Promise<TestAgent>;
  /**
   * {@link login} plus POST /onboarding, so the user has today's Day budget
   * (needed by GET /home and meal writes). Returns the authenticated agent.
   */
  onboard(email: string, body?: OnboardingBody): Promise<TestAgent>;
}

/**
 * Boot the AppModule for e2e testing: LLM_CLIENT + MailService overridden with
 * the fakes, the same global cookie-parser + ValidationPipe + AllExceptionsFilter
 * as src/main.ts, then `app.init()`. Ensures the dedicated test DB exists and is
 * migrated on first call (prepareTestDatabase). Does not reset data — call
 * `reset()` from `beforeEach`.
 */
export async function createTestApp(options: CreateTestAppOptions = {}): Promise<E2eTestApp> {
  await prepareTestDatabase();

  const llm = options.llm ?? new FakeLlmClient();
  const mail = options.mail ?? new FakeMailService();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LLM_CLIENT)
    .useValue(llm)
    .overrideProvider(MailService)
    .useValue(mail)
    .compile();

  const app = moduleRef.createNestApplication();
  // Replicated verbatim from src/main.ts (Swagger is omitted — not a
  // pipe/filter/interceptor; the JWT guard + ActivityInterceptor are wired as
  // APP_GUARD / APP_INTERCEPTOR providers in AppModule, so they run already).
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();

  const prisma = new PrismaClient();

  function agent(): TestAgent {
    return request.agent(app.getHttpServer());
  }

  async function login(email: string): Promise<TestAgent> {
    const client = agent();
    await client.post('/auth/magic-link').send({ email }).expect(200);

    const normalized = email.trim().toLowerCase();
    const links = mail.magicLinks().filter((sent) => sent.to === normalized);
    const latest = links.at(-1);
    if (latest === undefined) {
      throw new Error(`no magic link captured for ${email}`);
    }
    const token = new URL(latest.link).searchParams.get('token');
    if (token === null) {
      throw new Error(`magic link for ${email} carried no token`);
    }

    await client.get('/auth/callback').query({ token }).redirects(0).expect(302);
    return client;
  }

  async function onboard(
    email: string,
    body: OnboardingBody = DEFAULT_ONBOARDING,
  ): Promise<TestAgent> {
    const client = await login(email);
    await client.post('/onboarding').send(body).expect(201);
    return client;
  }

  async function reset(): Promise<void> {
    await resetDb(prisma);
  }

  async function close(): Promise<void> {
    await app.close();
    await prisma.$disconnect();
  }

  return { app, prisma, llm, mail, reset, close, agent, login, onboard };
}
