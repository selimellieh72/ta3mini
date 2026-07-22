# Rule 10 — Data & Prisma

Schema of record: `prisma/schema.prisma` (design: docs/ARCHITECTURE.md §4). Changes only via `npx prisma migrate dev --name <name>` — never manual SQL, never `db push` outside local experiments.

All Prisma access goes through `*.repository.ts` classes — services never touch `PrismaService` (rules/00, D21).

## Invariants (violating any of these is a bug, not a style choice)

1. **`localDate` convention:** every day-scoped row (`Day`, `Meal`, `ChatThread`, `XpEvent`, `DailyQuestState`, `SentEmail`, `DailySuggestion`) carries `localDate: String` in `'YYYY-MM-DD'`, computed **at write time** via `common/utils/local-day.ts` from `User.timezone`. Never derive a user's "today" with `new Date()` math inline; always use `local-day.ts`.
2. **Immutable past budgets (US-04):** `Day` rows for past dates are never updated. Profile edits recompute today + future only.
3. **XP is monotonic (US-10):** `XpEvent.amount > 0` always. No deductions, no deletions of XP on missed days. `@@unique([mealId, reason])` guards double-grants — keep it.
4. **Magic-link tokens (US-01/02):** store `sha256(raw)` only; raw token appears exclusively in the email. Verification requires `consumedAt IS NULL AND invalidatedAt IS NULL AND expiresAt > now()`, and consuming sets `consumedAt` atomically (single `updateMany` guarded on those conditions — no read-then-write race). Requesting a new LOGIN link invalidates prior LOGIN tokens for that email; issuance (invalidate + insert) runs in one transaction under a **per-email advisory xact lock** (D16) so concurrent resends can't leave two valid tokens. **Approved exception (2026-07-20):** a resend within 30 s of a still-valid LOGIN token is silently throttled — nothing is invalidated or sent (anti email-bombing guard; exactly one valid token remains either way).
5. **Token TTLs (D6):** `LOGIN` = 15 min; `AUTO_LOGIN` (email deep links) = 24 h. Both single-use.
6. **Seed foods win (US-05):** when a meal matches `SeedFood.name`/`aliases`, its macros come from the seed row (`source = SEED`, `seedFoodId` set). Model numbers are discarded. Enforced at **persistence time** in `MealsService` (re-match on every `POST /meals` save), not only at proposal time — a tampered or stale confirm must not bypass it. **Exception:** `POST /meals/:id/relog` copies the original row verbatim and skips re-matching — US-11 promises identical macros (D18).
7. **`User.xpTotal` is a cache** of `SUM(XpEvent.amount)`; update it in the same transaction as the `XpEvent` insert.
8. **Chat context (US-06):** last ≤10 messages of today's thread, `ORDER BY createdAt DESC LIMIT 10` reversed. Threads are per `(userId, localDate)` — never reuse yesterday's thread.
9. **Sent-email reservation (US-14, D13):** the `SentEmail` row for `(userId, kind, localDate, localHour)` is inserted **before** the SMTP call; the unique constraint makes each slot single-send across overlapping cron ticks. Cap check (`reminderCapPerDay`) happens before reserving. Send failure after reservation = skipped slot — a missed nudge beats a double one. No send without a prior reservation row.
10. **Meal writes are idempotent (D9):** `POST /meals` and `POST /meals/:id/relog` carry a client-generated `clientRequestId`; `@@unique([userId, clientRequestId])` plus meal insert + XP grant + quest progress + `xpTotal` update in a single transaction. A retry returns the existing meal, never a duplicate.
11. **Meal deletion is soft (D17):** `DELETE /meals/:id` sets `deletedAt`; the row, its idempotency key, and its XP survive (US-10: XP is never deducted). Every meal read filters `deletedAt: null`. Never hard-delete a meal.
12. **Chat clarify-once is lock-serialized (D16, amended 2026-07-20 with user approval):** `ChatService.handleMessage` uses two-phase locking: tx1 acquires the per-thread advisory xact lock, persists the USER message, and snapshots context; the LLM call runs lock-free (no DB connection held across the ≤5s external call, and the sent message survives an LLM 503); tx2 re-acquires the lock and re-verifies clarify-once in the same locked critical section as the ASSISTANT write — so concurrent sends still can't both pass the clarify-once check. Strict whole-turn serialization is deliberately NOT provided; two simultaneous sends on one thread may interleave message order.

## Seeds

`prisma/seed.ts` owns the Lebanon dish list (`SeedFood`) and the quest catalogue (`Quest`). Seeding is idempotent (upsert by `name`/`code`). Never seed user data.
