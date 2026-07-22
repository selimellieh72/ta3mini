import { validateEnv } from './env.schema';

// The LLM credentials are optional at boot (rules/40): the API must start and
// serve DB-only routes with LLM_API_KEY/LLM_MODEL missing or blank. These guard
// that normalization so a regression can't reintroduce a hard boot requirement.
describe('validateEnv — optional LLM credentials', () => {
  // Everything except the LLM vars; enough for a successful parse.
  const base = {
    DATABASE_URL: 'postgresql://ta3mini:ta3mini@localhost:5432/ta3mini',
    JWT_SECRET: 'a-long-random-secret',
    SMTP_HOST: 'smtp.example.com',
    SMTP_USER: 'user@example.com',
    SMTP_PASS: 'pass',
    SMTP_FROM: 'Ta3mini <no-reply@ta3mini.app>',
    APP_URL: 'http://localhost:3000',
  } as const;

  it('boots with LLM_API_KEY/LLM_MODEL entirely absent (both undefined)', () => {
    const env = validateEnv({ ...base });
    expect(env.LLM_API_KEY).toBeUndefined();
    expect(env.LLM_MODEL).toBeUndefined();
    // A var with a default is still filled in.
    expect(env.LLM_BASE_URL).toBe('https://openrouter.ai/api/v1');
  });

  it('treats an empty string (LLM_API_KEY= in .env) as absent', () => {
    const env = validateEnv({ ...base, LLM_API_KEY: '', LLM_MODEL: '' });
    expect(env.LLM_API_KEY).toBeUndefined();
    expect(env.LLM_MODEL).toBeUndefined();
  });

  it('passes real credentials through untouched', () => {
    const env = validateEnv({ ...base, LLM_API_KEY: 'sk-or-xyz', LLM_MODEL: 'openai/gpt-4o-mini' });
    expect(env.LLM_API_KEY).toBe('sk-or-xyz');
    expect(env.LLM_MODEL).toBe('openai/gpt-4o-mini');
  });
});
