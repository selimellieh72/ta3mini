# Rule 20 — API conventions

Endpoint inventory lives in docs/ARCHITECTURE.md §5. New endpoints require updating that table.

## Every endpoint

- **DTOs:** class-validator on all inputs (body + query), whitelisted via the global `ValidationPipe({ whitelist: true })`. No `any`, no raw `@Body()` without a DTO.
- **Swagger:** `@ApiTags`, `@ApiOperation`, and typed responses (`@ApiOkResponse` etc.) on every route. `/docs` must always render the full, accurate surface.
- **Auth:** JWT guard is global; opt out only with the `@Public()` decorator (allowed: `auth/*`, `/health`, `/docs`, `/notifications/unsubscribe`).

## Error contract

| Condition | Response |
|---|---|
| LLM timeout/unreachable/garbage-after-retry | **503** `{ "error": "llm_unavailable", "retryable": true }` |
| Validation failure | 400 (ValidationPipe default) |
| Missing/expired/used magic link | 401 `{ "error": "link_invalid" }` — same code for all three; don't leak which |
| Not owner of resource | 404 (not 403 — don't confirm existence) |
| Other domain errors | 4xx `{ "error": "<snake_case_code>", "message": "…" }` |

Never let a raw exception shape reach the client; the global `all-exceptions.filter.ts` owns the mapping.

## Behavioral constraints

- `GET /home` is the SPA's single composite load (US-16): DB-only, no LLM calls, target < 200 ms. Extend its payload rather than adding parallel main-screen endpoints.
- Ring status is `green | yellow | over` with `overBy` — never an error state, never blocks logging (US-09).
- `GET /days` paginates with `?before=<localDate>&limit=<n≤30>`; each day includes its own frozen budget (US-12).
- Chat returns **proposals**; persistence happens only on `POST /meals` after user confirmation (D9).
- `POST /meals` and `POST /meals/:id/relog` require a client-generated `clientRequestId` (UUID) in the body; retries are idempotent and return the original meal (D9).
- `DELETE /meals/:id` is a **soft delete**; XP already granted stays (US-10, D17).
- There is no `/suggestions/ask` endpoint: US-07's multi-turn refinement happens in `POST /chat/messages` via the `suggest_options` action (D19).
