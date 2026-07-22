import { ErrorResponseSchema, type ErrorResponse } from '@ta3mini/shared';
import type { z } from 'zod';

// A typed error carrying the server's `{ error, message?, retryable? }` body.
// React Query surfaces query/mutation failures as `Error`, so callers narrow
// with `error instanceof ApiError`.
export class ApiError extends Error {
  readonly status: number;
  readonly body: ErrorResponse;

  constructor(status: number, body: ErrorResponse) {
    super(body.message ?? body.error);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }

  get code(): string {
    return this.body.error;
  }

  get retryable(): boolean {
    return this.body.retryable === true;
  }

  /** The LLM seam is down (US-13): chat send / fresh suggestion only. */
  get isLlmUnavailable(): boolean {
    return this.status === 503 && this.body.error === 'llm_unavailable';
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  /** The user is signed in but has never completed onboarding (GET /home 409). */
  get isNotOnboarded(): boolean {
    return this.status === 409 && this.body.error === 'not_onboarded';
  }
}

export interface RequestInitJson {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: object;
  signal?: AbortSignal;
}

// The single fetch wrapper: relative URLs (same-origin via the dev proxy / prod
// ServeStatic), cookie session, JSON in/out. EVERY successful response is parsed
// through the caller-supplied shared schema — the server payload is never cast
// or trusted. Failures parse the shared error schema and throw a typed ApiError.
export async function apiRequest<TOut>(
  path: string,
  schema: z.ZodType<TOut>,
  init: RequestInitJson = {},
): Promise<TOut> {
  const hasBody = init.body !== undefined;
  const response = await fetch(path, {
    method: init.method ?? 'GET',
    credentials: 'include',
    signal: init.signal,
    headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(init.body) : undefined,
  });

  if (!response.ok) {
    const parsed = ErrorResponseSchema.safeParse(await response.json().catch(() => null));
    throw new ApiError(
      response.status,
      parsed.success
        ? parsed.data
        : { error: 'request_failed', message: `Request failed (${response.status})` },
    );
  }

  return schema.parse(await response.json());
}
