# Ta3mini

Guilt-free, chat-first calorie tracker for Lebanon. NestJS + Postgres + Prisma API, Vite + React SPA, one OpenRouter key for the AI. **The whole app runs locally with just Docker + an OpenRouter key.**

## Prerequisites

- **Docker** (Compose v2) — runs the API, Postgres, and the dev mail sink.
- **Node 22** — for the SPA dev server and the test gates.

## Run it (4 steps)

```bash
# 1. Config
cp .env.example .env
#    Then edit .env and set:
#      LLM_API_KEY   any OpenRouter key   (sk-or-...)
#      LLM_MODEL     any OpenRouter model (e.g. openai/gpt-4o-mini)
#      JWT_SECRET    any long random string

# 2. Boot the API + Postgres + mail sink, then seed Lebanon dishes + quests
docker compose up -d
npx prisma db seed

# 3. Start the SPA (proxies the API, keeps the session cookie same-origin)
npm install
npm run dev -w web

# 4. Open the app
#    http://localhost:5173  → sign in with your email
#    http://localhost:8025  → Mailpit: click the sign-in link that lands here
```

That's it. Sign-in is a magic **email** link — in dev the link never leaves your machine; it lands in Mailpit at **:8025**.

## Where things are

| What | URL |
|---|---|
| App (dev, Vite) | http://localhost:5173 |
| App (prod, served by the API) | http://localhost:3000 |
| Mailpit (your sign-in links) | http://localhost:8025 |
| Swagger API docs | http://localhost:3000/docs |
| Health check | http://localhost:3000/health |
| Prisma Studio | `docker compose --profile tools up studio` → http://localhost:5555 |

## Works without the OpenRouter key

Everything is DB-only **except** the two AI features. With `LLM_API_KEY` blank the API still boots and every screen works — you just can't:

- chat to log a meal (`POST /chat/messages` → `503 llm_unavailable`), or
- get a fresh daily suggestion card.

Manual meal logging, the calorie ring, history, XP/quests, reminders — all fine. Add the key anytime; it's read live.

## Monorepo map

```
src/        NestJS API (modular monolith: controller → service → repository → Prisma)
shared/     @ta3mini/shared — the zod API contract shared by API + SPA
web/        Vite + React SPA (builds to web/dist; served same-origin by the API in prod)
prisma/     schema, migrations, seed (Lebanon dishes + quests)
rules/      the binding architecture law (read before changing code)
docs/       ARCHITECTURE.md — the full design + rationale
```

## Gates

Run before every commit (the pre-commit hook is only a fast subset):

```bash
npm run lint && npm run typecheck && npm test
npm run test:integration -- --runInBand --forceExit
npm run test:e2e -- --runInBand --forceExit
npm run typecheck -w web && npm run build -w web
```

## Production

The runtime image bakes the built SPA and serves it same-origin (no separate web host):

```bash
docker compose -f docker-compose.prod.yml up -d --build
# App + API + Swagger all on http://localhost:3000
```
