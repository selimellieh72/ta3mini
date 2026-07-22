# @ta3mini/shared

The API contract: one zod schema (+ inferred type) per domain, barrel-exported from `src/index.ts`.

## Consumption

**TS source, no build step.** `main`/`types`/`exports` point straight at `src/index.ts`. The backend `tsc` resolves it through the workspace symlink; jest (e2e config) maps `@ta3mini/shared` to the source so ts-jest transpiles it at runtime; a Vite app compiles the linked TS source directly. There is no `dist/`, so nothing can go stale.

## Wire-format notes (contract models the JSON on the wire, not the class)

- **Dates → ISO strings.** `Meal.loggedAt`, `ChatThreadMessage.createdAt`, etc. are `Date` in memory but serialize to ISO strings; the schemas use `z.string()`.
- **`ChatThreadMessage.actionData`.** `Prisma.JsonValue` in memory; modelled as a generic recursive JSON value (`json.ts`). `undefined` object values are dropped by `JSON.stringify`, so the wire value is plain JSON.
- **`ChatMessageResponse.action`.** Mirrors the discriminated union in `src/chat/action-protocol.ts` (the real response), not the looser Swagger `ChatActionDto`.
- **`DaysQuery.limit`.** Defaults to 30 server-side: the schema INPUT makes it optional, the OUTPUT (`z.infer`) is a required `number` (matches the DTO).
