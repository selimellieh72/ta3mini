import { z } from 'zod';

// An optional secret that treats an empty string as absent: `LLM_API_KEY=` in
// .env (or the var missing entirely) both normalize to undefined, so validation
// does not fail at boot. Output type is `string | undefined`.
const optionalSecret = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value === '' ? undefined : value));

// Single source of truth for process env. Parsed once at boot; a failure here
// aborts startup with a readable list of what's wrong (rules/40).
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  DATABASE_URL: z.string().min(1),

  // LLM is OpenRouter (OpenAI-compatible models, D20). Only src/llm reads these.
  // API_KEY + MODEL are OPTIONAL at boot so DB-only routes serve with the LLM
  // unconfigured (rules/40, the hard invariant); when either is absent the
  // OpenRouter client short-circuits to LlmUnavailableError — chat + suggestions
  // 503, everything else keeps working.
  LLM_API_KEY: optionalSecret,
  LLM_MODEL: optionalSecret,
  LLM_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),

  JWT_SECRET: z.string().min(1),

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  // SMTP_USER/PASS are OPTIONAL (same empty-string-is-absent normalization as the
  // LLM vars): no-auth relays like the dev Mailpit sink need no credentials, so a
  // blank value must not fail boot. When either is absent MailService skips AUTH
  // entirely. Real relays still require them — set both in .env.
  SMTP_USER: optionalSecret,
  SMTP_PASS: optionalSecret,
  SMTP_FROM: z.string().min(1),

  APP_URL: z.string().url(),
});

// Typed, validated env. Every consumer gets this shape via AppConfigService.
export type Env = z.infer<typeof envSchema>;

// @nestjs/config passes raw process.env here; zod coerces + validates.
export function validateEnv(raw: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
