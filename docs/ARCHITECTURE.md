# Ta3mini Backend Architecture

**TL;DR — Decision:** Pragmatic NestJS **modular monolith** (one module per domain), with exactly **two hardened seams** — `LlmModule` and `MailModule` behind DI tokens with test fakes — and **machine-enforced import boundaries** (ESLint) so agent-written code can't drift. A **thin repository layer**: one `*.repository.ts` per module, the only classes that touch Prisma (ESLint-enforced, D21). Still no CQRS and no event bus. All day-scoped data keyed by a `localDate: 'YYYY-MM-DD'` string computed in the user's timezone.

**Stack (fixed):** NestJS + TypeScript, PostgreSQL, Prisma (+ Prisma Studio), Docker Compose, Swagger at `/docs`, Terminus health at `/health`, Nodemailer, JWT, `@nestjs/schedule` cron, LLM via **OpenRouter** (any model — `LLM_API_KEY` + `LLM_MODEL` config; OpenAI-compatible request shape, so a self-hosted endpoint stays a config-only swap, D20).

**Governance:** `CLAUDE.md` + `rules/` at repo root are the contract for every future agent. This doc is the reference; the rules are the law.

**Status: approved design — NOT yet implemented.** The repo currently contains only this doc, `CLAUDE.md`, and `rules/`. Everything in §2 onward is a target to scaffold; no source, Prisma, or Docker files exist yet.

---

## 1. How this was decided

Three architecture proposals were authored independently from distinct philosophies, then compared:

| | A — Modular monolith | B — Ports & adapters | C — Vertical slices + events |
|---|---|---|---|
| **Core idea** | Standard NestJS modules, services call Prisma directly | Pure domain, all I/O behind port interfaces | Code per capability, cross-cutting via EventEmitter2 |
| **Agent-friendliness** | ★★★ matches all NestJS training data | ★★ 4-file hop per feature, factory wiring | ★★ event indirection hides flow |
| **LLM isolation (US-13)** | Thin `LlmService`, good | Port + fakes, best | One slice owns it, good |
| **Testability** | Prisma mocks for services | Best (in-memory everything) | Real-DB slice tests |
| **Solo-dev tax** | Lowest | Mappers + factories + in-memory repos | Event debugging, reliability gap (lost in-process events) |
| **Drift protection** | None built in | ESLint boundary rule | Boundary lint + shared/ allowlist |

**Verdict:** A wins as the base — for a solo dev shipping an MVP with agent-written code, predictability beats purity, and every NestJS developer (human or model) reads the layout instantly. But A's raw form has two real weaknesses, fixed by grafting:

1. **From B:** the LLM and mail boundaries become **DI tokens with interface + fake** (`LLM_CLIENT`, `MailService`). This is B's entire payoff at ~5% of its cost — the two external dependencies (the declared SPOF and the SMTP side effect) are swappable and fakeable; everything else stays plain.
2. **From B/C:** **ESLint `no-restricted-imports` boundary rules** in CI. Discipline you have to remember rots in a month; a build error doesn't. This is the load-bearing mechanism behind `rules/`.
3. **From C:** **`localDate` as a `'YYYY-MM-DD'` string** computed in the user's timezone at write time. Per-user day rollover — the subtlest correctness hazard in the app — collapses into string equality. No `@db.Date`/UTC-midnight footguns.

**Also adopted from B (user directive, 2026-07-18 — D21):** a **repository layer**, in its lightweight form: concrete `@Injectable()` classes per module, returning Prisma-generated types. No port interfaces, no `useFactory` wiring, no row↔domain entity mappers — that ceremony is what made full ports-and-adapters negative ROI against one Postgres, and it stays rejected. **Rejected:** the rest of full ports-and-adapters, and the event bus (in-process events can be silently lost between commit and listener; direct service calls give the same decoupling for 3 call sites with none of the reliability gap). Key lesson kept from C anyway: DRY applies to *decisions* (budget formula, XP amounts, seed override — each lives once), not to `SELECT`s.

---

## 2. Target repo folder structure (to scaffold — none of this exists yet)

```
ta3mini/
├── CLAUDE.md                       # agent contract (pointer to rules/)
├── rules/                          # architecture law for agents — see §11
│   ├── 00-architecture.md
│   ├── 10-data.md
│   ├── 20-api.md
│   ├── 30-llm.md
│   └── 40-workflow.md
├── docs/
│   └── ARCHITECTURE.md             # this document
├── docker-compose.yml              # dev: api + postgres + llm + studio (profile: tools)
├── docker-compose.prod.yml         # prod overrides: built image, external LLM
├── Dockerfile                      # multi-stage: deps → build → dev / runtime
├── .dockerignore
├── .env.example
├── .eslintrc.cjs                   # includes the boundary rules (§10)
├── package.json
├── tsconfig.json
├── nest-cli.json
├── prisma/
│   ├── schema.prisma
│   ├── seed.ts                     # Lebanon dishes + quest catalogue
│   └── migrations/
├── test/
│   ├── jest-e2e.json
│   ├── fakes/
│   │   ├── fake-llm.client.ts      # scripted actions + timeout simulation
│   │   └── fake-mail.service.ts    # captures sent mail in memory
│   ├── support/test-db.ts          # migrate + truncate helpers
│   ├── integration/                # *.repository int-specs vs real test Postgres
│   └── e2e/
│       ├── auth.e2e-spec.ts
│       ├── chat.e2e-spec.ts
│       ├── meals.e2e-spec.ts
│       ├── home.e2e-spec.ts
│       ├── days.e2e-spec.ts
│       └── notifications.e2e-spec.ts
├── shared/                         # @ta3mini/shared — zod API contract (schemas + inferred types); consumed by src/ + web/
├── web/                            # Vite + React SPA (US-16); builds to web/dist, served same-origin in prod (rules/50)
└── src/
    ├── main.ts                     # bootstrap: Swagger /docs, ValidationPipe, filters, static web
    ├── app.module.ts
    ├── config/
    │   ├── config.module.ts        # @Global
    │   └── env.schema.ts           # zod-validated process.env
    ├── common/
    │   ├── decorators/current-user.decorator.ts
    │   ├── guards/jwt-auth.guard.ts
    │   ├── interceptors/activity.interceptor.ts   # upserts User.lastActiveAt (US-14 cancel)
    │   ├── filters/all-exceptions.filter.ts       # generic error shaping (LlmUnavailableError carries its own 503)
    │   └── utils/
    │       ├── local-day.ts        # localDate(tz, now) → 'YYYY-MM-DD' + window helpers
    │       ├── mifflin.ts          # pure budget math (Mifflin-St Jeor)
    │       └── hash.ts             # sha256 token hashing, HMAC unsubscribe token
    ├── prisma/
    │   ├── prisma.module.ts        # @Global
    │   ├── prisma.service.ts
    │   └── unit-of-work.ts         # UnitOfWork.run(tx => …): services own tx boundaries (D21)
    ├── llm/                        # ★ SEAM 1 — sole owner of the model endpoint
    │   ├── llm.module.ts           # binds LLM_CLIENT token → OpenRouterLlmClient
    │   ├── llm.types.ts            # LlmClient interface + LLM_CLIENT token + LlmUnavailableError
    │   │                           #   (extends ServiceUnavailableException — carries its own 503 body)
    │   └── openrouter-llm.client.ts # HTTP + Bearer LLM_API_KEY, 5s/attempt AbortController + backoff retry, nothing else
    ├── mail/                       # ★ SEAM 2 — sole owner of Nodemailer
    │   ├── mail.module.ts          # exports MailService
    │   ├── mail.service.ts
    │   └── templates/
    │       ├── magic-link.hbs
    │       ├── reminder.hbs
    │       └── weekly.hbs
    ├── auth/
    │   ├── auth.module.ts
    │   ├── auth.controller.ts
    │   ├── auth.service.ts
    │   ├── magic-link.service.ts   # create / verify / invalidate (single-use)
    │   ├── magic-link.repository.ts # token queries (guarded consume updateMany)
    │   ├── jwt.strategy.ts
    │   └── dto/request-magic-link.dto.ts
    ├── users/
    │   ├── users.module.ts
    │   ├── users.controller.ts     # GET /me, PATCH /me (timezone)
    │   ├── users.service.ts
    │   └── users.repository.ts
    ├── profile/
    │   ├── profile.module.ts
    │   ├── profile.controller.ts   # POST /onboarding, GET/PATCH /profile
    │   ├── profile.service.ts
    │   ├── profile.repository.ts
    │   └── dto/onboarding.dto.ts
    ├── days/
    │   ├── days.module.ts
    │   ├── days.controller.ts      # GET /days (history)
    │   ├── days.service.ts         # ensureDay snapshot (days.repository + mifflin), pagination
    │   ├── days.repository.ts      # Day rows + Profile read for ensureDay (module-scoped, not table-scoped)
    │   └── dto/query-days.dto.ts
    ├── home/
    │   ├── home.module.ts
    │   ├── home.controller.ts      # GET /home (composite)
    │   └── home.service.ts         # one-directional hub: assembles day + meals + quests + card + thread
    ├── meals/
    │   ├── meals.module.ts
    │   ├── meals.controller.ts     # POST /meals, POST /meals/:id/relog, DELETE /meals/:id
    │   ├── meals.service.ts
    │   ├── meals.repository.ts     # meal writes accept optional tx (UnitOfWork)
    │   ├── seed-foods.service.ts   # Lebanon dish alias-matching logic (seed always wins)
    │   ├── seed-foods.repository.ts
    │   └── dto/create-meal.dto.ts
    ├── chat/
    │   ├── chat.module.ts
    │   ├── chat.controller.ts      # POST /chat/messages, GET /chat/thread
    │   ├── chat.service.ts         # orchestration: thread, context, seed override, clarify-once
    │   ├── chat.repository.ts      # threads + messages
    │   ├── action-protocol.ts      # zod schemas for the LLM JSON actions (§6)
    │   ├── system-prompt.ts        # THE versioned prompt constant
    │   └── dto/chat-message.dto.ts
    ├── suggestions/
    │   ├── suggestions.module.ts
    │   ├── suggestions.controller.ts  # GET /suggestions/daily
    │   ├── suggestions.service.ts     # daily card only (cached per localDate); US-07 lives in chat
    │   └── suggestions.repository.ts
    ├── gamification/
    │   ├── gamification.module.ts
    │   ├── gamification.service.ts    # awardMealXp (never negative), xp totals
    │   ├── gamification.repository.ts # XP + quest state writes accept optional tx
    │   ├── quests.service.ts          # daily quest state + progress
    │   └── quest-rules.ts             # pure: which quests advance for a meal
    ├── notifications/
    │   ├── notifications.module.ts
    │   ├── notifications.controller.ts # GET/PATCH /notifications/prefs, GET /notifications/unsubscribe
    │   ├── notifications.service.ts    # shouldSendReminder() decision fn, sent-log cap
    │   ├── notifications.repository.ts # prefs + SentEmail reservation insert
    │   ├── reminders.cron.ts           # @Cron('*/15 * * * *')
    │   └── weekly.cron.ts              # @Cron('0 * * * *'), fires on local Monday 09:00
    └── health/
        ├── health.module.ts
        ├── health.controller.ts        # GET /health
        └── llm.health-indicator.ts     # reports llm up/down WITHOUT failing overall status
```

---

## 3. Module map & allowed imports

| Module | Responsibility | May import | Stories |
|---|---|---|---|
| `config`, `prisma` | Env + DB client, `@Global` | — | all |
| **`llm`** ★ | HTTP to model endpoint, 5s/attempt timeout + bounded backoff retry. Zero business logic. | config | US-13 |
| **`mail`** ★ | Nodemailer + templates. Zero business logic. | config | US-01/02/14/15 |
| `auth` | Magic links (create/verify/invalidate), JWT | mail, users | US-01, US-02, US-14 |
| `users` | User row, timezone, `lastActiveAt` | — | US-01 |
| `profile` | Onboarding, budget calc, settings edits | days | US-03, US-04 |
| `days` | `ensureDay` snapshot, history pagination | — (Prisma + `common` utils only) | US-04, US-12 |
| `home` | `GET /home` composite assembly (read-only hub) | days, meals, gamification, suggestions, chat | US-08, 09, 10, 16 |
| `meals` | Meal writes, re-log, seed-food lookup | days, gamification | US-05, US-11 |
| `chat` | Thread, LLM orchestration, seed precedence, clarify-once, `suggest_options` refinement | **llm**, meals, days | US-05, 06, **07**, 13 |
| `suggestions` | Daily suggestion card only (cached per localDate) | **llm**, days, meals | US-08 |
| `gamification` | XP events, daily quests | — | US-10 |
| `notifications` | Prefs, crons, sent-log cap, unsubscribe | **mail**, auth, users | US-14, US-15 |
| `health` | `/health` | **llm** | constraint |

**Hard boundaries (ESLint-enforced, see §10):**
- Only `chat`, `suggestions`, `health` may import from `src/llm`.
- Only `auth`, `notifications` may import from `src/mail`; only `src/mail` may import `nodemailer`.
- Only `src/llm` may reference `LLM_BASE_URL`/`LLM_API_KEY` or speak HTTP to the model.
- `auth` never imports `notifications` (the `mail` split exists precisely to break this cycle).
- **The module graph is a DAG.** `home` is the only fan-in hub; nothing imports `home`. No `forwardRef` anywhere — needing one means the design is wrong.
- **Repository layer (D21):** within every module the flow is controller → service → repository → Prisma. Only `*.repository.ts` files (plus `src/prisma/**` and the health DB ping) may inject `PrismaService`. Repositories hold queries only — no business rules; services hold no raw Prisma calls. Repositories are **module-scoped, not table-scoped**: `DaysRepository` may read `Profile` for `ensureDay` without importing the profile module, which keeps the DAG intact. Transactions: services call `UnitOfWork.run(tx => …)` and repository methods accept an optional `tx` client — that is how D9's meal + XP + quest single transaction spans `MealsRepository` and `GamificationRepository`.

---

## 4. Prisma schema

```prisma
generator client { provider = "prisma-client-js" }

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum Sex              { MALE FEMALE }
enum ActivityLevel    { SEDENTARY LIGHT MODERATE ACTIVE VERY_ACTIVE }
enum GoalPace         { MAINTAIN MILD MODERATE AGGRESSIVE }
enum MealSource       { LLM SEED RELOG MANUAL }
enum ChatRole         { USER ASSISTANT }
enum ChatActionType   { LOG_MEAL CLARIFY SUGGEST_OPTIONS OFF_TOPIC }
enum MagicLinkPurpose { LOGIN AUTO_LOGIN }
enum EmailKind        { REMINDER WEEKLY }   // auth emails are audited via MagicLinkToken, not here

model User {
  id           String    @id @default(cuid())
  email        String    @unique
  timezone     String    @default("Asia/Beirut")
  onboardedAt  DateTime?
  xpTotal      Int       @default(0)          // denormalized cache; XpEvent is source of truth
  lastActiveAt DateTime?                       // set by ActivityInterceptor (US-14 cancel)
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  profile      Profile?
  days         Day[]
  meals        Meal[]
  threads      ChatThread[]
  magicLinks   MagicLinkToken[]
  xpEvents     XpEvent[]
  questStates  DailyQuestState[]
  notifPref    NotificationPref?
  sentEmails   SentEmail[]
  suggestions  DailySuggestion[]
}

model MagicLinkToken {
  id            String           @id @default(cuid())
  email         String                            // user may not exist yet (signup)
  userId        String?
  user          User?            @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash     String           @unique          // sha256(raw); raw only ever in the email
  purpose       MagicLinkPurpose @default(LOGIN)
  expiresAt     DateTime                          // LOGIN: 15 min · AUTO_LOGIN: 24 h (§8)
  consumedAt    DateTime?                         // single-use gate (US-02)
  invalidatedAt DateTime?                         // resend kills all prior LOGIN tokens (US-02)
  createdAt     DateTime         @default(now())

  @@index([email, createdAt])
}

model Profile {
  userId    String        @id
  user      User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  age       Int
  sex       Sex
  heightCm  Float
  weightKg  Float
  activity  ActivityLevel
  goalPace  GoalPace
  updatedAt DateTime      @updatedAt
}

// One row per user per local day. The budget that APPLIED that day — immutable
// once the day is past (US-04). Created lazily on first read/write of a new day.
model Day {
  id             String   @id @default(cuid())
  userId         String
  user           User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  localDate      String                            // 'YYYY-MM-DD' in user's tz
  budgetKcal     Int
  proteinTargetG Int
  carbTargetG    Int
  fatTargetG     Int
  createdAt      DateTime @default(now())

  meals Meal[]

  @@unique([userId, localDate])
}

model Meal {
  id              String     @id @default(cuid())
  userId          String
  user            User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  dayId           String
  day             Day        @relation(fields: [dayId], references: [id], onDelete: Cascade)
  localDate       String
  clientRequestId String                            // client-generated UUID per confirm/relog tap
  name            String
  kcal       Int
  proteinG   Float
  carbG      Float
  fatG       Float
  source     MealSource
  seedFoodId String?
  seedFood   SeedFood?  @relation(fields: [seedFoodId], references: [id], onDelete: SetNull)
  loggedAt   DateTime   @default(now())
  deletedAt  DateTime?                            // DELETE /meals is a soft delete (D17); reads filter null

  xpEvents XpEvent[]

  @@unique([userId, clientRequestId])              // idempotency: a retried POST is a no-op (D9)
  @@index([userId, localDate])
  @@index([userId, loggedAt])
}

// One thread per user per local day — "resets daily" for free (US-06).
model ChatThread {
  id        String        @id @default(cuid())
  userId    String
  user      User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  localDate String
  createdAt DateTime      @default(now())
  messages  ChatMessage[]

  @@unique([userId, localDate])
}

model ChatMessage {
  id         String          @id @default(cuid())
  threadId   String
  thread     ChatThread      @relation(fields: [threadId], references: [id], onDelete: Cascade)
  role       ChatRole
  content    String
  actionType ChatActionType?
  actionData Json?                                 // validated action payload (assistant turns)
  createdAt  DateTime        @default(now())

  @@index([threadId, createdAt])                   // ORDER BY createdAt DESC LIMIT 10
}

model SeedFood {
  id          String   @id @default(cuid())
  name        String   @unique                     // 'kibbeh'
  aliases     String[]                             // ['kibbe','kebbe','kubba']
  kcal        Int
  proteinG    Float
  carbG       Float
  fatG        Float
  servingDesc String                               // '1 piece (~90g)'
  createdAt   DateTime @default(now())

  meals Meal[]
}

model XpEvent {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  mealId    String?
  meal      Meal?    @relation(fields: [mealId], references: [id], onDelete: SetNull)
  amount    Int                                    // always > 0 — XP is never deducted (US-10)
  reason    String                                 // 'meal_logged' | 'quest_complete:LOG_3'
  localDate String
  createdAt DateTime @default(now())

  @@unique([mealId, reason])                       // idempotency: one grant per meal per reason
  @@index([userId, localDate])
}

model Quest {
  id          String            @id @default(cuid())
  code        String            @unique            // 'LOG_3'
  title       String
  description String
  targetCount Int
  xpReward    Int
  active      Boolean           @default(true)
  states      DailyQuestState[]
}

model DailyQuestState {
  id          String    @id @default(cuid())
  userId      String
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  questId     String
  quest       Quest     @relation(fields: [questId], references: [id], onDelete: Cascade)
  localDate   String
  progress    Int       @default(0)
  completedAt DateTime?

  @@unique([userId, questId, localDate])
  @@index([userId, localDate])
}

model NotificationPref {
  userId            String    @id
  user              User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  reminderEnabled   Boolean   @default(true)
  reminderHours     Int[]     @default([13, 20])   // user-local hours (US-14, configurable)
  reminderCapPerDay Int       @default(2)
  weeklyEnabled     Boolean   @default(true)
  unsubscribedAt    DateTime?
  unsubToken        String    @unique              // stable HMAC — old email links work forever
  updatedAt         DateTime  @updatedAt
}

// Reservation-then-send (D13): this row is inserted BEFORE the SMTP call. The
// unique constraint makes each slot single-send even across overlapping cron
// ticks or restarts. Cap enforcement + audit for scheduled emails (US-14/15).
model SentEmail {
  id        String    @id @default(cuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  kind      EmailKind
  localDate String
  localHour Int                                     // reminder slot hour; 9 for WEEKLY
  sentAt    DateTime  @default(now())

  @@unique([userId, kind, localDate, localHour])
  @@index([userId, localDate, kind])
}

// Cached daily suggestion card (US-08). Regenerated lazily per localDate.
model DailySuggestion {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  localDate String
  payload   Json                                    // { text, meal? }
  createdAt DateTime @default(now())

  @@unique([userId, localDate])
}
```

**Why the schema looks like this:**
- **`localDate: String`** everywhere day-scoped: computed once at write time by `local-day.ts` from `User.timezone`. Reads are string equality/ranges — no timezone math at query time, no `@db.Date` UTC-midnight bugs.
- **US-02** (single-use/expiry/invalidation) = three nullable timestamps on `MagicLinkToken`; verify requires `consumedAt`, `invalidatedAt` null and `expiresAt` future. Raw token never stored. Issuance (invalidate-prior + insert-new) runs in one transaction under a **per-email Postgres advisory xact lock** so concurrent resends can't leave two valid tokens (D16). Consumption is a single guarded `updateMany` — no read-then-write race.
- **US-04** = `Day` is an immutable snapshot; profile edits recompute today + future only.
- **US-10** = `amount` always positive (service-enforced) + `@@unique([mealId, reason])` makes XP grants idempotent.
- **Meal idempotency (D9)** = `@@unique([userId, clientRequestId])`: a lost response + client retry returns the existing meal instead of double-logging it (and its XP). Meal insert, XP grant, quest progress, and `xpTotal` update run in one transaction. `DELETE /meals` is a **soft delete** (`deletedAt`), so the idempotency key and granted XP survive — a replayed confirm can never resurrect a deleted meal or re-grant its XP (D17). All meal reads filter `deletedAt: null`.
- **US-14** cap = count `SentEmail(kind=REMINDER, localDate=today)` vs `reminderCapPerDay`; the per-slot unique constraint is the race-proof backstop (D13).
- **US-15** = stable `unsubToken` (HMAC), never expires, `unsubscribedAt` persists.

---

## 5. API surface

All routes JWT-guarded except `auth/*`, `/health`, `/docs`, `/notifications/unsubscribe`. DTOs use class-validator; everything is decorated for Swagger (`@nestjs/swagger`), served at **`/docs`**.

| Method | Path | Purpose | Story |
|---|---|---|---|
| POST | `/auth/magic-link` | Request/resend link; invalidates prior LOGIN tokens | US-01, US-02 |
| GET | `/auth/callback?token=` | Verify (single-use) → upsert user → set JWT cookie → redirect SPA | US-01, 02, 14 |
| POST | `/auth/logout` | Clear session cookie | — |
| GET | `/me` | Current user + onboarding status | US-01 |
| PATCH | `/me` | Update timezone | — |
| POST | `/onboarding` | Quiz → compute budget → create today's `Day` | US-03 |
| GET | `/profile` | Current answers | US-04 |
| PATCH | `/profile` | Edit answers → recompute today + future budgets | US-04 |
| **GET** | **`/home`** | **Composite main-screen payload (one round trip)** | US-08, 09, 10, 16 |
| POST | `/chat/messages` | Send text → LLM action (proposal, not yet saved). **US-07's multi-turn "what should I eat?" refinement lives here** — the `suggest_options` action inside today's thread; there is no separate ask endpoint (D19) | US-05, 06, 07, 13 |
| GET | `/chat/thread` | Today's thread (last ≤10) | US-06 |
| POST | `/meals` | Confirm & persist a proposed/suggested meal (idempotent via `clientRequestId`) | US-05, US-07 |
| POST | `/meals/:id/relog` | Copy a past meal to today, identical macros (DB-only, idempotent) | US-11 |
| DELETE | `/meals/:id` | Soft-delete a mislogged meal (XP already granted stays — US-10) | US-05 |
| GET | `/days?before=<date>&limit=30` | History pages, each day + its frozen budget **+ its meals** | US-12 |
| GET | `/suggestions/daily` | Daily card (cached per localDate) | US-08 |
| GET | `/notifications/prefs` | Reminder/weekly settings | US-14, 15 |
| PATCH | `/notifications/prefs` | Update hours, cap, weekly toggle | US-14 |
| GET | `/notifications/unsubscribe?token=` | Persist opt-out (stable token) | US-15 |
| GET | `/health` | DB + LLM reachability (see below) | US-13 |
| GET | `/docs` | Swagger UI | constraint |

**`GET /home` response** (assembled by `HomeService`, ~5 explicit queries, **zero LLM calls**):

```jsonc
{
  "user":  { "id": "…", "email": "…", "timezone": "Asia/Beirut", "xpTotal": 1240 },
  "today": { "localDate": "2026-07-18", "budgetKcal": 2100, "consumedKcal": 1450,
             "remainingKcal": 650, "status": "green" /* green|yellow|over */, "overBy": 0 },
  "macros": { "protein": {"consumed": 88, "target": 150},
              "carb":    {"consumed": 160, "target": 210},
              "fat":     {"consumed": 45,  "target": 70} },
  "meals":  [ { "id": "…", "name": "Shawarma sandwich", "kcal": 610, "proteinG": 28,
                "carbG": 52, "fatG": 30, "source": "SEED", "loggedAt": "…" } ],
  "quests": [ { "code": "LOG_3", "title": "Log 3 meals", "progress": 2,
                "targetCount": 3, "completed": false, "xpReward": 20 } ],
  "dailySuggestion": { "text": "…", "meal": { "name": "…", "kcal": 520 } }, // null until generated via GET /suggestions/daily (or if the LLM was down)
  "thread": [ { "role": "USER", "content": "…", "createdAt": "…" } ]        // last ≤10
}
```

**`/health` semantics (deliberate):** overall status is governed by the **DB check only**. The custom LLM indicator (cheap `GET ${LLM_BASE_URL}/models` with a short timeout) reports `llm: up|down` in the payload but never flips the endpoint to 503 — the app is usable without the model (US-13), and container orchestration must not restart a healthy API because OpenRouter is unreachable.

**Error contract:** `LlmUnavailableError` extends Nest's `ServiceUnavailableException` and carries `{ "error": "llm_unavailable", "retryable": true }` in its own body — it serializes to **503** natively, so the global filter never needs to import from `src/llm` (boundary-safe, D14). The filter shapes all other domain errors to conventional 4xx with `{ "error": "<code>", "message": "…" }`.

---

## 6. LLM integration (the JSON action protocol)

**Seam:** `src/llm/llm.types.ts`

```ts
export const LLM_CLIENT = Symbol('LlmClient');

export interface LlmClient {
  /** Raw completion. Throws LlmUnavailableError on timeout/network/5xx. */
  complete(messages: LlmMessage[]): Promise<string>;
  /** For /health. Never throws. */
  ping(): Promise<boolean>;
}
```

`OpenRouterLlmClient` POSTs to `${LLM_BASE_URL}/chat/completions` (default `https://openrouter.ai/api/v1` — OpenAI-compatible) with `Authorization: Bearer ${LLM_API_KEY}`, `model: ${LLM_MODEL}` (**any OpenRouter model id** — swapping models is an env change, zero code), `response_format: json_object`, `temperature: 0.2`, and an `AbortController` firing at **5000 ms per attempt** (US-13 hard cap). Transient failures — timeout, connection failure, 408/429/5xx, malformed body — retry inside the client on a jittered exponential backoff (1s/2s/4s/8s → 5 attempts, ≈40s worst-case wall; free-tier 429s clear in seconds, so the caller's request usually just stays pending a little longer and the UI shows loading). Non-retryable 4xx (bad key/model/request) fail immediately; exhaustion collapses into `LlmUnavailableError` and the user's Retry button remains the final fallback. Because the request shape is OpenAI-compatible, pointing `LLM_BASE_URL` at a self-hosted endpoint (Ollama, vLLM) later is config-only (D20).

**Protocol** (`chat/action-protocol.ts`, zod-validated — the model's output is never trusted):

```jsonc
// exactly one of, discriminated on "action":
{ "action": "log_meal", "assistant_text": "Got it — logging your shawarma.",
  "meal": { "name": "Shawarma sandwich", "kcal": 610,
            "protein_g": 28, "carb_g": 52, "fat_g": 30 } }

{ "action": "clarify", "assistant_text": "Quick question —",
  "question": "Fried kibbeh or baked (bil-sanieh)?",           // at most ONE per exchange (US-06)
  "fallback_meal": { "name": "Fried kibbeh (2 pieces)", "kcal": 290,   // model's best guess —
                     "protein_g": 12, "carb_g": 20, "fat_g": 17 } }    // used when the clarify budget is spent (D15)

{ "action": "suggest_options", "assistant_text": "Three that fit your 650 kcal left:",
  "options": [ { "name": "…", "kcal": 520, "protein_g": 45, "carb_g": 30, "fat_g": 22 } ] } // ≤3 (US-07)

{ "action": "off_topic", "assistant_text": "I'm your food buddy — let's keep it about meals 🙂" }
```

**`ChatService.handleMessage` flow** (two-phase locking under the **per-thread Postgres advisory xact lock**, D16 as amended 2026-07-20: tx1 holds the lock to persist the user message + snapshot context; the LLM call runs lock-free; tx2 re-acquires the lock and re-verifies clarify-once in the same critical section as the assistant write — two racing requests still can't both slip past the clarify-once check, the sent message survives an LLM 503, and no DB connection is held across the external call):
1. Get/create today's `ChatThread` (`localDate` key); persist the user message.
2. Build context: `[system-prompt, …last ≤10 messages of today's thread]` + remaining-kcal budget line. The just-persisted user message is the most recent of those ≤10 — it is **never appended a second time**. `system-prompt.ts` is a versioned constant — prompt changes are code-reviewed in git.
3. `LLM_CLIENT.complete()` → zod-parse. Invalid JSON → **one** repair retry → still invalid → throw `LlmUnavailableError` → the standard 503 (D14). A reachable model that can't speak the protocol is unavailable for our purposes; `clarify` is reserved for genuine questions, never used as an error disguise. Never a crash, never a garbage meal.
4. **Clarify-once (US-06) is enforced in code, not trusted to the model:** every `clarify` carries a required `fallback_meal` (the model's best guess — see protocol above). If the previous assistant action today was already `clarify`, the service converts a second `clarify` into a `log_meal` proposal built from its `fallback_meal` (D15).
5. **Seed precedence (US-05):** on `log_meal` (including clarify fallbacks), `SeedFoodsService.match(name)` checks `SeedFood.name`/`aliases`. On hit, macros are **overwritten** with seed values, `source = SEED`. The seed list always wins over model numbers.
6. Persist the assistant message with `actionType`/`actionData`; return the action. The meal is saved only when the user confirms via `POST /meals` (or taps "Log it" on a suggestion) — an idempotent write keyed by `clientRequestId`, in which `MealsService` **re-runs the seed match at save time**, so a tampered or stale confirm can never persist a seed dish with foreign macros (D10). Exception: `POST /meals/:id/relog` copies the original row **verbatim** (name, macros, `seedFoodId`) and skips re-matching — US-11 promises identical macros, even if the seed list changed since (D18).

US-07's back-and-forth ("something cold", "no fried") is just further chat turns: each lands in today's thread, the model returns a revised `suggest_options`, and "Log it" posts the picked option to `POST /meals`. No separate suggestion-conversation state exists or is needed (D19).

**Blast radius = one module.** `/home`, `/days`, `/meals/*` (including re-log), the ring, and macros never touch `src/llm`. Pull the `LLM_API_KEY` or lose the route to OpenRouter: chat returns a friendly 503; everything else works. That is US-13, by construction.

---

## 7. Cron + email design

**Activity tracking (US-14 cancellation):** a global `ActivityInterceptor` on authenticated routes upserts `User.lastActiveAt` (throttled to once/minute). "Active today" = `lastActiveAt` falls within today's local-day window. Opening the app, chatting, or logging all count — exactly what "any app activity cancels the rest of that day's nudges" means. O(1) check, no extra table, no events.

**`reminders.cron.ts`** — `@Cron('*/15 * * * *')`, thin trigger; all logic in `NotificationsService.shouldSendReminder(user, now, sentToday)` (pure decision function, unit-tested with a fixed clock):
1. Skip unless `reminderEnabled` and not `unsubscribedAt`.
2. Compute user-local hour. Fire only when a configured slot (`reminderHours`, default 13 & 20) is due and unsent (`SentEmail.localHour`).
3. Skip if active today (`lastActiveAt` in today's window).
4. Skip if `SentEmail(REMINDER, today)` count ≥ `reminderCapPerDay`.
5. Send — **reservation first (D13):** insert the `SentEmail` row for `(userId, REMINDER, today, slotHour)` *before* touching SMTP; the unique constraint makes a concurrent or restarted tick a no-op. Then mint an `AUTO_LOGIN` magic link (24 h TTL, single-use) → `MailService.sendReminder(email, deepLink)`. If the send fails after the reservation, the slot is simply skipped — a missed nudge beats a double one. The deep link hits `GET /auth/callback` — same consume path as signup — and lands on chat, logged in (US-14).

Auth magic-link emails are **not** logged in `SentEmail` — `MagicLinkToken` is their audit trail, and legitimate resends must never be blocked by a slot constraint.

**`weekly.cron.ts`** — `@Cron('0 * * * *')`; fires per user when local time crosses Monday 09:00 and no `SentEmail(WEEKLY)` exists in the last 7 local days. Same reservation-first insert (`localHour = 9`). Content: days-logged count + one positive highlight. Skips if `weeklyEnabled` false or unsubscribed (US-15).

**No midnight rollover cron.** `Day` snapshots regenerate **lazily** via `DaysService.ensureDay` on the first read/write of a new local day. The daily suggestion card regenerates lazily too, but only in `SuggestionsService.getDailyCard`, reached solely via `GET /suggestions/daily`; `home`'s composite load reads the cached card DB-only (`peekDailyCard`) and never generates (rules/20 — `GET /home` makes no LLM calls), never from `days`, which imports no feature modules (D4). This eliminates an entire class of per-timezone cron bugs; a "missed" rollover self-heals on next request.

Scale note: both crons scan all users — fine to ~10k users. The upgrade path (BullMQ per-user jobs) is recorded, not built.

---

## 8. Decision log

| # | Decision | Rationale |
|---|---|---|
| D1 | Base = modular monolith; grafts from B (seams) and C (localDate) | §1. Predictability for agent-written code beats purity. |
| D2 | Only two DI-token seams: `LLM_CLIENT`, `MailService` | The only external dependencies; everything else is Postgres. Full ports layer = negative ROI. |
| D3 | `localDate` `'YYYY-MM-DD'` string, computed at write time | Kills tz/UTC-date bugs; queries become string compares. |
| D4 | Lazy day snapshot, no midnight cron | Fewer moving parts; self-healing; per-tz correctness for free. |
| D5 | Activity = `User.lastActiveAt` via interceptor | Covers all activity (US-14 "any activity"), O(1) cron check, no event bus needed. |
| D6 | Magic links: LOGIN 15 min / AUTO_LOGIN 24 h, both single-use + hashed | 15-min is the story's signup rule (US-01); a 13:00 nudge clicked at 19:00 must still log in (US-14 AC3). Wider window accepted for a low-sensitivity app; tighten to 2–3 h if threat model changes. |
| D7 | `/health` 200 while LLM down (reported as degraded detail) | US-13: app is usable without the model; don't let orchestration kill a healthy API. |
| D8 | zod for env + LLM output; class-validator for HTTP DTOs | class-validator feeds Nest's ValidationPipe + Swagger; zod is better at parsing untrusted JSON. |
| D9 | Chat returns a *proposal*; `POST /meals` persists after user confirm, **idempotently** keyed by a client-generated `clientRequestId` (unique per user); meal + XP + quest + `xpTotal` in one transaction | US-05 AC1 requires a confirm step; "Log it" (US-07) reuses the endpoint; a network retry can never double-log a meal or its XP. |
| D10 | Meal macros seed-overridden at proposal time **and re-enforced at save time** in `MealsService` | User confirms the numbers they'll actually get, and the persistence path can't be bypassed by a tampered or stale confirm. |
| D11 | No CQRS, no event bus, no message broker | Solo dev, one Postgres, 3 would-be event call sites. Recorded so future agents don't "improve" them in. *(Amended 2026-07-18: the original "no repository layer" clause is superseded by D21.)* |
| D12 | Frontend (`web/`) out of scope; placeholder + ServeStatic in prod | This is the backend architecture; US-16 constrains the API shape (`/home` composite), which is honored. |
| D13 | Scheduled emails use **reservation-then-send**: `SentEmail` row inserted before SMTP, `@@unique([userId, kind, localDate, localHour])` | Kills the check-then-send race (double nudges across overlapping ticks/restarts); failure after reservation = skipped slot — a missed nudge beats a double one. |
| D14 | Model garbage-after-repair-retry surfaces as the same 503 `llm_unavailable` as a dead endpoint | One rule-compliant outcome (rules/20); `clarify` stays reserved for genuine questions and never disguises errors. |
| D15 | Every `clarify` action carries a required `fallback_meal` | Makes clarify-once (US-06) mechanically satisfiable — the second-clarify override has validated meal data to log instead of fabricating fields. |
| D16 | Postgres **advisory xact locks** serialize the two race-prone critical sections: magic-link issuance (per email) and the chat clarify-once check (per thread, two-phase: lock held in tx1 for the user-message write and re-acquired in tx2 for the verify+assistant write; the LLM call between them runs lock-free — amended 2026-07-20, user-approved) | Concurrent resends can't leave two valid tokens; concurrent chat sends can't both pass the clarify-once check, while the user's message stays durable across LLM failures and no DB connection is pinned during the external call (bounded by the client's retry budget). Cheapest concurrency control that needs no schema change. |
| D17 | `DELETE /meals` is a **soft delete** (`deletedAt`); reads filter it out | Preserves the `clientRequestId` idempotency key and the granted XP (US-10: never deducted) — a replayed confirm can't resurrect a deleted meal or double-grant. |
| D18 | Re-log copies the original meal **verbatim** and skips seed re-matching | US-11 promises identical macros; the copied values were already seed-blessed or user-confirmed at original log time. |
| D19 | US-07 refinement lives entirely in the chat thread (`suggest_options` action); no `/suggestions/ask` endpoint | The story specifies "multi-turn via today's thread (last ≤10 msgs)" — the chat thread IS the conversation state. One less endpoint, no duplicate state contract. |
| D20 | **LLM provider = OpenRouter** (user directive, 2026-07-18): any model via `LLM_API_KEY` + `LLM_MODEL`; no local Ollama container anywhere | User wants to plug in any OpenRouter key/model. OpenAI-compatible request shape retained, so self-hosted endpoints remain a config-only swap. US-13 handling is unchanged — a hosted API is still the single point of failure. |
| D21 | **Repository layer** (user directive, 2026-07-18, supersedes part of D11): one concrete `*.repository.ts` per module — the only classes that inject `PrismaService` (ESLint-enforced). Repositories return Prisma types; queries only, no business rules. Services own transaction boundaries via `UnitOfWork.run`; repository methods take an optional `tx`. No port interfaces, no entity mappers. | Clean service-layer testing (mock repositories, never Prisma) and one greppable place per module for every query — without the full ports-and-adapters ceremony that stays rejected. |

---

## 9. Testing strategy

| Tier | Scope | LLM/mail handling |
|---|---|---|
| **Pure unit** (no DB) | `mifflin.ts`, `local-day.ts` (rollover + DST edges — test hardest), `quest-rules.ts`, `action-protocol` zod schemas, `shouldSendReminder` with fixed clock | n/a |
| **Service unit** | `ChatService` (seed override, clarify-once, invalid-JSON → 503), `SeedFoodsService.match`, `GamificationService` (never-negative invariant) — all against **faked repositories** (plain jest mocks of the repository classes; no Prisma mocking anywhere) | `FakeLlmClient` injected via `LLM_CLIENT` token |
| **Repository integration** (real test Postgres) | each `*.repository.ts`: `localDate` grouping, `/days` pagination, guarded token consumption, soft-delete filtering, transactional meal+XP write via `UnitOfWork` | n/a |
| **Contract** | `OpenRouterLlmClient` against a nock/msw stub: auth header + request shape, 5s abort, retry schedule (429 retried, 401 not, bounded exhaustion), malformed body → `LlmUnavailableError` | real HTTP semantics, faked server |
| **E2E** (real test Postgres, `test-db.ts` reset) | magic-link full loop incl. second-use rejection (US-02); chat→confirm→`/home` ring update; **double-submit of `POST /meals` returns the same meal once** (D9); **LLM-down suite**: fake throws → `/chat/messages` 503 while `/home` + `/days` stay 200 (US-13); history pagination (US-12); reminder cap + slot uniqueness (US-14) | `overrideProvider(LLM_CLIENT)` / `MailService` → fakes; crons invoked directly with frozen clock |

Definition of done for any task: typecheck + lint (including boundary rules) + relevant tests green.

---

## 10. Enforcement — how agents are kept honest

Three mechanisms, weakest to strongest:

1. **`CLAUDE.md`** (repo root): loaded into every agent session. Points to `rules/`, states the non-negotiables, lists commands.
2. **`rules/`**: one file per concern (architecture, data, API, LLM, workflow). Written as testable statements ("only `chat`, `suggestions`, `health` may import `src/llm`"), not vibes.
3. **ESLint boundary rules** (CI-failing — the one that actually works):

> **Implementation note (2026-07-19):** the excerpt below is *illustrative of intent*, not the literal shape. ESLint overrides **replace** (not merge) a same-named rule, so three independent `no-restricted-imports` overrides would leave only the last one active. The real `.eslintrc.cjs` uses a base override carrying **all** restriction groups plus per-allowed-directory overrides that re-declare the still-applicable subset. It additionally enforces `@typescript-eslint/no-explicit-any` and a `no-restricted-syntax` ban on `TSUnknownKeyword` (rules/40). `.eslintrc.cjs` is the source of truth.

```js
// .eslintrc.cjs (excerpt)
overrides: [
  { // nobody imports the LLM seam except its allowed consumers
    files: ['src/**/*.ts'],
    excludedFiles: ['src/llm/**', 'src/chat/**', 'src/suggestions/**', 'src/health/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [
      { group: ['**/llm/**'], message: 'Only chat, suggestions, health may use the LLM seam (rules/00-architecture.md).' },
    ]}]},
  },
  { // nobody touches nodemailer or the mail module except auth/notifications
    files: ['src/**/*.ts'],
    excludedFiles: ['src/mail/**', 'src/auth/**', 'src/notifications/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [
      { group: ['nodemailer', '**/mail/**'], message: 'Only auth and notifications may send mail (rules/00-architecture.md).' },
    ]}]},
  },
  { // PrismaService only inside repositories (+ prisma module itself, health DB ping)
    files: ['src/**/*.ts'],
    excludedFiles: ['src/**/*.repository.ts', 'src/prisma/**', 'src/health/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [
      { group: ['**/prisma/prisma.service'], message: 'Only repositories touch Prisma (rules/00-architecture.md, D21).' },
    ]}]},
  },
]
```

---

## 11. Docker & environments

| Service | Dev (`docker-compose.yml`) | Prod (`docker-compose.prod.yml` overlay) |
|---|---|---|
| `api` | build target `dev`, source mount, `start:dev`, entrypoint runs `prisma migrate deploy` | built `runtime` image, no mount, serves `web/dist` via ServeStatic, `restart: unless-stopped` |
| `postgres` | `postgres:16-alpine`, volume `pgdata`, `pg_isready` healthcheck | same (or managed PG via `DATABASE_URL`) |
| `studio` | `--profile tools`: `npx prisma studio` on :5555 | never shipped |

- **There is no LLM container** (D20): the model is OpenRouter in every environment, reached over HTTPS with the user's API key. The LLM is not — and cannot be — a boot dependency; the API starts and serves all DB-only routes with the key missing or the provider down (US-13).
- `api` `depends_on` postgres (healthy) only.
- `Dockerfile` multi-stage: `deps` → `build` (nest build + prisma generate) → `dev` / `runtime` (node:22-slim, prod deps only).
- Env via `.env` (zod-validated at boot): `DATABASE_URL`, `LLM_API_KEY`, `LLM_MODEL` (any OpenRouter model id), `LLM_BASE_URL` (default `https://openrouter.ai/api/v1`), `JWT_SECRET`, `SMTP_*`, `APP_URL`.

---

## 12. Build order

| Phase | Ships | Stories | Why here |
|---|---|---|---|
| 0 | Scaffold, Docker, Prisma schema + migrate + seed, config, filters, `/health`, `/docs`, **ESLint boundary rules** | constraints | Lock the guardrails before any feature code exists. |
| 1 | `mail`, magic-link request/verify/invalidate, JWT, guard | US-01, **US-02** | Gates everything; the failure case is the same code path — build it now. |
| 2 | Onboarding, `mifflin`, `Day` snapshots | US-03, **US-04** | The ring is meaningless without a budget; snapshot semantics must precede meals. |
| 3 | Manual `POST /meals` **with gamification in the same transaction** (XP + quests + `xpTotal`), `ensureDay`, `GET /home`, re-log, `ActivityInterceptor` | US-09, **US-10**, **US-11**, US-16 | A usable app with zero LLM — and meal writes are born transactional with their XP effects (rules/10 #10), never retrofitted. |
| 4 | `llm` seam + `OpenRouterLlmClient` + fake, action protocol, seed foods, chat incl. `suggest_options` refinement | US-05, US-06, US-07, **US-13** | The SPOF lands with its failure handling and fakes in the same phase. |
| 5 | Daily suggestion card | US-08 | Reuses the LLM seam + needs meal history to exist. |
| 6 | History pagination | US-12 | Pure read over populated tables. |
| 7 | Notification prefs, reminder + weekly crons, unsubscribe, auto-login links | US-14, US-15 | Depends on auth, mail, meals, activity — all now in place. |
| 8 | Hardening: e2e suite, tz/DST edges, prod compose, seed-list curation | — | Lock correctness on the two riskiest areas: timezones and LLM failure. |

Critical path 0→3 yields a working manual tracker before the model is ever involved — the single point of failure is de-risked by proving the app stands without it.
