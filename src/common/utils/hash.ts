import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Token hashing + HMAC helpers. Magic-link tokens are stored as sha256(raw)
// only (rules/10 #4); the unsubscribe token is a stable HMAC (US-15).

/** Hex sha256 of a string. */
export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** Hex HMAC-sha256 of a string under a secret. */
export function hmacSha256(input: string, secret: string): string {
  return createHmac('sha256', secret).update(input).digest('hex');
}

/**
 * The stable unsubscribe token for a user: `hmac(userId, secret)` (US-15). The
 * formula lives here ONCE (D21: repositories hold queries, not business rules),
 * so auth's signup provisioning and the notifications lazy-create mint identical
 * tokens and old email links keep working. Callers pass the finished token into
 * their repositories as plain data.
 */
export function unsubTokenFor(userId: string, secret: string): string {
  return hmacSha256(userId, secret);
}

/** Constant-time check that `expected` is the HMAC of `input` under `secret`. */
export function verifyHmac(input: string, secret: string, expected: string): boolean {
  const actual = Buffer.from(hmacSha256(input, secret));
  const candidate = Buffer.from(expected);
  if (actual.length !== candidate.length) {
    return false;
  }
  return timingSafeEqual(actual, candidate);
}

/** URL-safe random token (default 32 bytes → 43-char base64url). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}
