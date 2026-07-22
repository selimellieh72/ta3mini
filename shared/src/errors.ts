import { z } from 'zod';

// The error contract (rules/20): every domain error is `{ error, message? }`.
// Two codes carry a deliberately different body and are modelled explicitly.
export const ErrorResponseSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  retryable: z.boolean().optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

// LLM-down 503: owns its own `retryable` flag, carries no message (D14).
export const LlmUnavailableErrorSchema = z.object({
  error: z.literal('llm_unavailable'),
  retryable: z.literal(true),
});
export type LlmUnavailableErrorBody = z.infer<typeof LlmUnavailableErrorSchema>;

// A missing/expired/used/invalidated magic link: one opaque body, no message,
// leaking nothing about which failure occurred (rules/20).
export const LinkInvalidErrorSchema = z.object({
  error: z.literal('link_invalid'),
});
export type LinkInvalidErrorBody = z.infer<typeof LinkInvalidErrorSchema>;
