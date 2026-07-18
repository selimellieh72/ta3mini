// Shared auth constants. TTLs follow D6 / rules/10 #5.
export const SESSION_COOKIE = 'ta3mini_session';

/** JWT lifetime (30d) — the string form for @nestjs/jwt signOptions. */
export const JWT_EXPIRES_IN = '30d';

/** Session cookie maxAge in ms, matching the JWT lifetime. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** LOGIN magic link TTL: 15 minutes (US-01). */
export const LOGIN_TTL_MS = 15 * 60 * 1000;

/** AUTO_LOGIN deep-link TTL: 24 hours (US-14). */
export const AUTO_LOGIN_TTL_MS = 24 * 60 * 60 * 1000;

/** Silently skip re-issuing a LOGIN link created within this window. */
export const RESEND_THROTTLE_MS = 30 * 1000;
