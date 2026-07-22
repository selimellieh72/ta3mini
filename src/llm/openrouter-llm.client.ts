import { Injectable, Logger, Optional } from '@nestjs/common';
import { AppConfigService } from '../config/config.module';
import { LlmClient, LlmMessage, LlmUnavailableError } from './llm.types';

// Hard timeouts (rules/30, US-13): 5s per completion attempt, 2s on the health ping.
const COMPLETION_TIMEOUT_MS = 5000;
const PING_TIMEOUT_MS = 2000;
const TEMPERATURE = 0.2;

// Backoff schedule between completion attempts (rules/30): free-tier OpenRouter
// rate-limits (429) are the common failure, and they clear within seconds. Each
// delay is jittered ±25%; attempts = delays + 1 → worst-case wall ≈ 40s with
// every attempt timing out, ≈ 15s when the upstream fails fast.
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];
const JITTER_RATIO = 0.25;

// Injectable knobs so contract tests can exercise the abort + retry paths fast.
export interface OpenRouterClientTuning {
  timeoutMs?: number;
  retryDelaysMs?: number[];
}

// The one field we read off an OpenAI-compatible /chat/completions response.
interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

// Internal per-attempt failure: carries only whether another attempt could help.
// Never escapes complete() — callers still see the single LlmUnavailableError.
class AttemptFailure extends Error {
  constructor(readonly retryable: boolean) {
    super('llm attempt failed');
  }
}

// ★ SEAM 1 production client (rules/30, D20). Transport ONLY — no prompts, no
// parsing, no business logic. POSTs OpenAI-compatible /chat/completions to
// LLM_BASE_URL with `Authorization: Bearer LLM_API_KEY` and `model: LLM_MODEL`;
// transient failures (timeout / network / 408 / 429 / 5xx / malformed body) are
// retried on the backoff schedule above, non-retryable 4xx and missing
// credentials fail immediately, and exhaustion collapses into a single
// LlmUnavailableError. Swapping models or providers is env-only (D20).
@Injectable()
export class OpenRouterLlmClient implements LlmClient {
  private readonly logger = new Logger(OpenRouterLlmClient.name);
  private readonly timeoutMs: number;
  private readonly retryDelaysMs: number[];

  constructor(
    private readonly config: AppConfigService,
    @Optional() tuning?: OpenRouterClientTuning,
  ) {
    this.timeoutMs = tuning?.timeoutMs ?? COMPLETION_TIMEOUT_MS;
    this.retryDelaysMs = tuning?.retryDelaysMs ?? RETRY_DELAYS_MS;
  }

  async complete(messages: LlmMessage[]): Promise<string> {
    // No key/model configured (rules/40): fail closed to the same 503 as an
    // outage — never speak HTTP without credentials, and never retry.
    const creds = this.credentials();
    if (creds === null) {
      throw new LlmUnavailableError();
    }
    const attempts = this.retryDelaysMs.length + 1;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.attemptCompletion(creds, messages);
      } catch (error) {
        const retryable = error instanceof AttemptFailure ? error.retryable : true;
        const delayMs = this.retryDelaysMs[attempt];
        if (!retryable || delayMs === undefined) {
          throw new LlmUnavailableError();
        }
        this.logger.warn(
          `LLM attempt ${attempt + 1}/${attempts} failed; retrying in ~${delayMs}ms`,
        );
        await sleepWithJitter(delayMs);
      }
    }
  }

  private async attemptCompletion(
    creds: { apiKey: string; model: string },
    messages: LlmMessage[],
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.config.get('LLM_BASE_URL')}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${creds.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: creds.model,
          temperature: TEMPERATURE,
          response_format: { type: 'json_object' },
          messages,
        }),
      });
      if (!response.ok) {
        // 408/429/5xx are transient (rate limit, upstream flap); every other
        // 4xx means the request itself is bad — retrying can't fix a bad key.
        throw new AttemptFailure(isRetryableStatus(response.status));
      }
      // response.json() is `any` by lib typing; narrowed to the shape we read.
      const data = (await response.json()) as ChatCompletionResponse;
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        // Free-tier models occasionally 200 with an empty/garbage body — transient.
        throw new AttemptFailure(true);
      }
      return content;
    } catch (error) {
      if (error instanceof AttemptFailure) {
        throw error;
      }
      // Timeout (AbortError), connection failure, malformed JSON: all transient.
      throw new AttemptFailure(true);
    } finally {
      clearTimeout(timer);
    }
  }

  async ping(): Promise<boolean> {
    // Unconfigured LLM reads as unreachable — no HTTP, /health degrades cleanly.
    // Single-shot on purpose: /health must answer fast, never sit in backoff.
    const creds = this.credentials();
    if (creds === null) {
      return false;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
    try {
      const response = await fetch(`${this.config.get('LLM_BASE_URL')}/models`, {
        method: 'GET',
        signal: controller.signal,
        headers: { Authorization: `Bearer ${creds.apiKey}` },
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  // LLM_API_KEY + LLM_MODEL are optional at boot (rules/40); read both here and
  // return null when either is missing so complete()/ping() can fail closed
  // without ever hitting the network. A blank var surfaces as '' (env schema
  // normalizes it, and ConfigService's process.env fallback can still yield '')
  // — treat empty and undefined alike. Only src/llm reads these vars (rules/00).
  private credentials(): { apiKey: string; model: string } | null {
    const apiKey = this.config.get('LLM_API_KEY');
    const model = this.config.get('LLM_MODEL');
    if (!apiKey || !model) {
      return null;
    }
    return { apiKey, model };
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function sleepWithJitter(delayMs: number): Promise<void> {
  const jittered = delayMs * (1 - JITTER_RATIO + Math.random() * 2 * JITTER_RATIO);
  return new Promise((resolve) => setTimeout(resolve, jittered));
}
