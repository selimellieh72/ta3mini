import { Request } from 'express';
import { SESSION_COOKIE } from './auth.constants';
import { cookieExtractor } from './jwt.strategy';

// Builds a minimal express Request carrying only the cookies map the extractor
// reads (cookie-parser populates `req.cookies`).
function requestWithCookies(cookies?: Record<string, string>): Request {
  return { cookies } as Partial<Request> as Request;
}

describe('cookieExtractor', () => {
  it('returns the session JWT from the ta3mini_session cookie', () => {
    const req = requestWithCookies({ [SESSION_COOKIE]: 'jwt-token-abc' });
    expect(cookieExtractor(req)).toBe('jwt-token-abc');
  });

  it('returns null when the session cookie is absent', () => {
    const req = requestWithCookies({ other: 'value' });
    expect(cookieExtractor(req)).toBeNull();
  });

  it('returns null when there is no cookies object at all', () => {
    const req = requestWithCookies(undefined);
    expect(cookieExtractor(req)).toBeNull();
  });
});
