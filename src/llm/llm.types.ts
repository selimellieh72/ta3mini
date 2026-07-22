import { ServiceUnavailableException } from '@nestjs/common';

// ★ SEAM 1 — the contract + DI token for the model endpoint. Only chat,
// suggestions, health may import this file (ESLint-enforced, rules/00). The
// bound client is transport-only; all business logic lives in chat (rules/30).

export const LLM_CLIENT = Symbol('LlmClient');

// OpenAI-compatible chat message. `system` carries the prompt + budget line;
// `user`/`assistant` mirror the persisted thread (ChatRole).
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmClient {
  /** Raw completion. Throws LlmUnavailableError on timeout/network/non-2xx (rules/30). */
  complete(messages: LlmMessage[]): Promise<string>;
  /** For /health. Never throws — resolves to reachability. */
  ping(): Promise<boolean>;
}

// The single 503 the model's failure surfaces as (rules/20, D14). Extends Nest's
// ServiceUnavailableException so it serializes to 503 carrying this exact body
// through default handling — the all-exceptions filter passes it through
// untouched (the body already carries an `error` key), so nothing outside the
// allowed LLM importers ever needs to reference it (boundary-safe).
export class LlmUnavailableError extends ServiceUnavailableException {
  constructor() {
    super({ error: 'llm_unavailable', retryable: true });
  }
}
