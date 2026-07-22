# Rule 40 — Workflow & definition of done

## Definition of done (every task, no exceptions)

1. `npm run typecheck` clean.
2. `npm run lint` clean — **including the boundary rules**. `npm run lint` covers `src`, `test`, `shared`, AND `web/src` in one command. Never edit `.eslintrc.cjs` exception lists to make code compile; restructure instead.
   - **`any` and `unknown` are banned** in `src/` (user directive, 2026-07-19) **and in `web/src/`** (rules/50): `@typescript-eslint/no-explicit-any: error` plus a `no-restricted-syntax` ban on `TSUnknownKeyword`. Type every value properly; at trust boundaries (LLM output, env, API responses), parse with zod schemas whose input is typed by the schema itself, and type catch-clause errors explicitly where accessed. Never suppress with `eslint-disable`.
3. Tests relevant to the change pass; new logic ships with tests per the tier table in docs/ARCHITECTURE.md §9.
4. Schema changed? A committed migration exists (`prisma/migrations/`), and `prisma/seed.ts` still runs idempotently.
5. New/changed endpoint? Swagger decorators complete + the endpoint table in docs/ARCHITECTURE.md §5 updated.
6. **Web-touching change?** Also: `npm run typecheck -w web` clean **and** `npm run build -w web` succeeds (rules/50).

A **pre-commit hook** (husky) runs eslint on staged files and commitlint on the message — a fast guard, **not** a substitute for the full gates above. Never rely on the hook alone to call a task done.

## Environment

- Dev runs through `docker compose up` (api + postgres). The LLM is **OpenRouter** — external in every environment, no container (D20). The API must boot and serve DB-only routes with `LLM_API_KEY` missing or the provider unreachable — that's a test, not an accident.
- Secrets/config only via `.env` (validated by `src/config/env.schema.ts`). Adding an env var = update `env.schema.ts` + `.env.example` in the same change.
- Prisma Studio: `docker compose --profile tools up studio` (:5555). Never expose Studio in prod compose.

## Testing rules

- LLM and mail are **always faked** outside `src/llm` contract tests: `overrideProvider(LLM_CLIENT)` / `MailService` with the fakes in `test/fakes/`.
- Services are unit-tested against **faked repositories** (jest mocks of the repository classes — never mock Prisma). Repositories are tested in `test/integration/` against the real test Postgres.
- Cron logic is tested by calling the decision function (`shouldSendReminder`) with a fixed clock — never by waiting on schedules.
- Timezone/rollover logic (`local-day.ts`) gets edge-case tests (Beirut midnight, DST transitions) whenever touched. It is the app's #1 correctness risk.

## Docs hygiene

`docs/ARCHITECTURE.md` is the reference; `rules/` is the law. If implementation legitimately needs to deviate, stop and surface the conflict to the user — do not silently diverge, and do not edit the rules to match the code after the fact.
