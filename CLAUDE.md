# Ta3mini — agent contract

Guilt-free, chat-first calorie tracker for Lebanon. NestJS + TypeScript + PostgreSQL + Prisma + Docker. The LLM is **OpenRouter** (any model — `LLM_API_KEY` + `LLM_MODEL` env vars, OpenAI-compatible); it parses meals, everything else is DB-only.

**Before writing any code, read the rule files in `rules/`.** They are binding. The full design (with rationale) is in `docs/ARCHITECTURE.md` — consult it when a rule needs context; when they conflict, `rules/` wins.

## Non-negotiables (short form — details in rules/)

- **Architecture:** modular monolith, one Nest module per domain; within a module: controller → service → repository → Prisma. Only `*.repository.ts` files touch `PrismaService` (ESLint-enforced). Do NOT introduce CQRS, event buses, port interfaces, entity mappers, or other new layers. (`rules/00-architecture.md`)
- **Two seams only:** all LLM traffic goes through `src/llm` (`LLM_CLIENT` token, 5s timeout); all email goes through `src/mail`. Import boundaries are ESLint-enforced — if lint fails on an import, fix your design, don't loosen the rule. (`rules/00-architecture.md`)
- **Data:** day-scoped rows use `localDate: 'YYYY-MM-DD'` strings computed from `User.timezone`. Past `Day` budgets are immutable. XP is never negative, never deducted. Magic-link tokens are stored hashed, single-use. (`rules/10-data.md`)
- **API:** every endpoint has class-validator DTOs + Swagger decorators. LLM-down surfaces as 503 `{ error: "llm_unavailable", retryable: true }`; DB-only routes must keep working with the LLM dead. (`rules/20-api.md`)
- **LLM:** JSON action protocol is zod-validated; model output is never trusted. Seed foods always override model macros. At most one clarifying question, enforced in code. (`rules/30-llm.md`)
- **Workflow:** migrations via `prisma migrate dev`, never manual SQL. A task is done only when typecheck + lint + relevant tests pass. (`rules/40-workflow.md`)

## Commands

```bash
docker compose up -d                      # api + postgres (LLM is OpenRouter — external, no container)
docker compose --profile tools up studio  # Prisma Studio on :5555
npm run start:dev                         # API with hot reload (outside docker)
npx prisma migrate dev --name <name>      # create + apply a migration
npx prisma db seed                        # Lebanon dishes + quests
npm run lint && npm run typecheck && npm test
npm run test:e2e                          # real test Postgres, fakes for LLM/mail
```

Swagger: http://localhost:3000/docs · Health: http://localhost:3000/health
