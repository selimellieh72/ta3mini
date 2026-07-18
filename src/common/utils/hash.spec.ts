import { hmacSha256, randomToken, sha256, verifyHmac } from './hash';

describe('sha256', () => {
  it('produces the known hex digest for a fixed input', () => {
    expect(sha256('hello')).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );
  });

  it('is stable across calls and sensitive to input', () => {
    expect(sha256('token-abc')).toBe(sha256('token-abc'));
    expect(sha256('token-abc')).not.toBe(sha256('token-abd'));
  });
});

describe('hmacSha256 / verifyHmac', () => {
  it('verifies a digest computed under the same secret', () => {
    const digest = hmacSha256('unsub:user-1', 'secret-key');
    expect(verifyHmac('unsub:user-1', 'secret-key', digest)).toBe(true);
  });

  it('rejects a digest under a different secret', () => {
    const digest = hmacSha256('unsub:user-1', 'secret-key');
    expect(verifyHmac('unsub:user-1', 'other-key', digest)).toBe(false);
  });

  it('rejects a tampered payload', () => {
    const digest = hmacSha256('unsub:user-1', 'secret-key');
    expect(verifyHmac('unsub:user-2', 'secret-key', digest)).toBe(false);
  });

  it('rejects a malformed digest without throwing (length mismatch)', () => {
    expect(verifyHmac('unsub:user-1', 'secret-key', 'deadbeef')).toBe(false);
  });
});

describe('randomToken', () => {
  it('is url-safe and 43 chars for the default 32 bytes', () => {
    const token = randomToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token).toHaveLength(43);
  });

  it('is unique across calls', () => {
    expect(randomToken()).not.toBe(randomToken());
  });
});
