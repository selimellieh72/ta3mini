# Rule 00 — Architecture boundaries

**Style:** pragmatic NestJS modular monolith. One module per domain under `src/`. Within a module: controller → service → repository → `PrismaService`. No other layers.

## Module map (fixed — do not add modules without updating this file AND docs/ARCHITECTURE.md §3)

`config` `prisma` `llm` `mail` `auth` `users` `profile` `days` `home` `meals` `chat` `suggestions` `gamification` `notifications` `health` + `common/`

**The module graph is a DAG.** `home` is the only fan-in hub (imports `days`, `meals`, `gamification`, `suggestions`, `chat`; nothing imports `home`). `days` imports no feature modules. No `forwardRef` anywhere — if you think you need one, the design is wrong; restructure.

## Import boundaries (ESLint-enforced; violations fail CI)

| Boundary | Rule |
|---|---|
| **LLM seam** | Only `chat`, `suggestions`, `health` may import from `src/llm`. Only `src/llm` may reference `LLM_BASE_URL`/`LLM_API_KEY` or speak HTTP to the model (OpenRouter, D20). All LLM calls go through the `LLM_CLIENT` token (`LlmClient` interface). `LlmUnavailableError` extends `ServiceUnavailableException` and carries its own 503 body — nothing outside the allowed importers ever needs to reference it. |
| **Mail seam** | Only `auth`, `notifications` may import from `src/mail`. Only `src/mail` may import `nodemailer`. |
| **Auth cycle** | `auth` never imports `notifications`. (The `mail` module exists to break this cycle — don't merge them back.) |
| **common/** | Only guards, decorators, interceptors, filters, and pure utils (`local-day`, `mifflin`, `hash`). No Prisma queries, no business rules, no services. |
| **Repositories (D21)** | Only `*.repository.ts` files (plus `src/prisma/**` and the health DB ping) may inject `PrismaService`. Repositories hold queries only — no business rules; services hold no raw Prisma calls. Repositories are module-scoped, not table-scoped (e.g. `DaysRepository` may read `Profile` — that keeps the module DAG intact). Transactions: services call `UnitOfWork.run(tx => …)`; repository methods accept an optional `tx`. Repositories are concrete `@Injectable()` classes returning Prisma types — **no** port interfaces, **no** entity mappers. |

If an import fails the boundary lint: your design is wrong — restructure the call. Never widen the ESLint exception list to make a feature compile.

## Forbidden patterns (recorded decisions — do not "improve" them in)

- No CQRS, no event bus/EventEmitter for domain logic, no message broker (D11). Cross-module effects are direct service calls (e.g. `MealsService` → `GamificationService.awardMealXp`).
- No layers beyond controller → service → repository (D21): no use-case classes, no port interfaces over repositories, no row↔domain entity mappers.
- No midnight rollover cron. Day snapshots and the daily suggestion regenerate lazily via `DaysService.ensureDay` (D4).
- No new npm dependencies without explicit user approval.

## The one hard invariant

**Every route except `/chat/messages` and `/suggestions/*` must work with the LLM API unreachable** — missing `LLM_API_KEY`, provider outage, network down (US-13). If your change makes `/home`, `/days`, or `/meals/*` touch `src/llm`, it is wrong.
