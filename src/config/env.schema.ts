import { z } from 'zod';

// Single source of truth for process env. Parsed once at boot; a failure here
// aborts startup with a readable list of what's wrong (rules/40).
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  DATABASE_URL: z.string().min(1),

  // LLM is OpenRouter (OpenAI-compatible models, D20). Only src/llm reads these.
  LLM_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().min(1),
  LLM_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),

  JWT_SECRET: z.string().min(1),

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().min(1),
  SMTP_PASS: z.string().min(1),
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
