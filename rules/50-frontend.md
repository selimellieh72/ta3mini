# Rule 50 — Frontend (web/)

`web/` is the React SPA (Vite + TypeScript + Tailwind v4). It is a **pure client of the API**: it renders state and posts user intent, nothing more. Business rules, budget math, seed precedence, and XP all live in the backend — never re-implement them in the browser.

## Invariants (violating any of these is a bug, not a style choice)

1. **Contract source is `@ta3mini/shared` only.** `web/` imports API request/response types and their zod schemas from `@ta3mini/shared` — never from backend `src/**`, never by hand-copying a shape. The backend never imports `@ta3mini/web`. Both directions are ESLint-enforced (`.eslintrc.cjs`); a boundary lint failure means the design is wrong — restructure, don't loosen the rule.
2. **Every API response is zod-parsed before use.** Parse each response through its `@ta3mini/shared` schema at the client boundary (`web/src/api/`); never cast a `fetch`/`Response` body with `as`. Unparsed network data is untrusted input, same as LLM output on the backend.
3. **No `any`, no `unknown`, no `ts-ignore` in `web/src`.** Same ban as the backend (rules/40): `@typescript-eslint/no-explicit-any: error` + the `no-restricted-syntax` `TSUnknownKeyword` ban, ESLint-enforced over `web/src/**/*.{ts,tsx}`. Type every value; never suppress with `eslint-disable`. React hooks hygiene is enforced too: `react-hooks/rules-of-hooks: error`, `react-hooks/exhaustive-deps: warn`.
4. **Approved dependency set (new deps need user approval — same as the backend).** `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `zod`, `tailwindcss` v4 (+ its Vite plugin), and `@ta3mini/shared`. Adding any other runtime dependency requires explicit user approval.

## Design invariants (mirror the API rules)

- **Mobile-first.** Layouts are designed for a phone viewport first; larger screens are progressive enhancement. `/home` is the single main screen (one composite load, rules/20).
- **The ring is encouraging, never an error.** Ring status is `green | yellow | over` with `overBy` — `over` is styled as a state, never an error, never a blocker, and never red-alarm framing (mirrors rules/20 US-09). Logging always succeeds regardless of ring state.
- **Relative API URLs.** The client calls same-origin relative paths (e.g. `/home`, `/chat/messages`) — the Vite dev proxy handles dev, same-origin serving handles prod (see `web/vite.config.ts`). Never hardcode a host/port or an absolute API base URL.

## Definition of done for web changes

A web-touching task is done only when all pass:

1. `npm run typecheck -w web` clean.
2. `npm run lint` clean (the root lint covers `web/src` — see rules/40).
3. `npm run build -w web` succeeds.

The pre-commit hook (eslint on staged files) is a fast guard, not a substitute for these gates.
