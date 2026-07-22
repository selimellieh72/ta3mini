# Rule 30 — LLM protocol

The model is the app's declared single point of failure (US-13). These rules keep its blast radius to one module.

## Client (`src/llm`)

- One interface: `LlmClient { complete(messages): Promise<string>; ping(): Promise<boolean> }`, bound to the `LLM_CLIENT` token. Production: `OpenRouterLlmClient` — OpenAI-compatible `/chat/completions` against `LLM_BASE_URL` (default `https://openrouter.ai/api/v1`) with `Authorization: Bearer LLM_API_KEY` and `model: LLM_MODEL` (any OpenRouter model id; swapping models/providers is env-only, D20). Tests: `test/fakes/fake-llm.client.ts`.
- **Hard 5-second per-attempt timeout** via `AbortController`. Transient failures — timeout, connection failure, 408/429/5xx, malformed body — auto-retry inside the client with jittered exponential backoff (1s/2s/4s/8s → 5 attempts, ≈40s worst-case wall; the caller's request just stays pending, so the user sees loading). Non-retryable 4xx (bad key/model/request) and missing credentials fail immediately. Exhaustion throws `LlmUnavailableError`; the user's Retry button is the last resort, not the first.
- The client is transport-only: no prompts, no parsing, no business logic in `src/llm`.

## Action protocol (owned by `chat/action-protocol.ts`, zod)

Model output is untrusted input. It must parse to exactly one of:

| action | payload | constraint |
|---|---|---|
| `log_meal` | `assistant_text`, `meal { name, kcal, protein_g, carb_g, fat_g }` | macros non-negative, kcal 1–5000 |
| `clarify` | `assistant_text`, `question`, `fallback_meal` | **one** question max (US-06); `fallback_meal` (required) = the model's best-guess `log_meal` payload |
| `suggest_options` | `assistant_text`, `options[]` | ≤3 options (US-07) |
| `off_topic` | `assistant_text` | the scope guard — agent talks food only |

Parse failure → one repair retry → still failing → throw `LlmUnavailableError` → 503 `llm_unavailable` (rules/20, D14). `clarify` is never used as an error disguise. Never crash, never persist unvalidated model output.

## Orchestration rules (`chat.service.ts`)

1. Context = system prompt + last ≤10 messages of **today's** thread + remaining-kcal line. Never more history.
2. **Clarify-once is code-enforced:** if the previous assistant action today was `clarify`, convert a second `clarify` into a `log_meal` proposal from its `fallback_meal` (then seed-overridden). Do not trust the prompt to enforce this — the required `fallback_meal` is what makes the override possible (D15).
3. **Seed precedence:** `log_meal` proposals (including clarify fallbacks) are matched against `SeedFood` (name + aliases) *before* being shown to the user; on match, seed macros replace model macros. The user confirms the numbers they'll actually get, and `MealsService` re-matches at save time (D10, rules/10 #6).
4. The system prompt lives in `chat/system-prompt.ts` as a versioned constant. Prompt changes are code changes: PR-reviewed, with the protocol examples updated in lockstep with `action-protocol.ts`.

## Testing

Any change to chat/suggestions ships with: `FakeLlmClient` unit coverage of the new path, and the LLM-down e2e (`/chat/messages` → 503 while `/home` + `/days` → 200) still green.
