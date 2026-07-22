import {
  ArgumentsHost,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';

// The global error-shaper (rules/20). F7: an HttpException body already carrying
// an `error` key is inspected — the two contractually message-shaped codes pass
// through byte-for-byte, every other error-only domain body is guaranteed a
// `message`. Matched on the code string, so the filter never imports src/llm.

interface CapturedBody {
  error?: string;
  message?: string;
  retryable?: boolean;
}

interface Captured {
  status: number;
  body: CapturedBody;
}

// Drive the filter with a minimal ArgumentsHost and capture the response.
function runFilter(exception: Error): Captured {
  const captured: Captured = { status: 0, body: {} };
  const res = {
    status(code: number) {
      captured.status = code;
      return this;
    },
    json(payload: CapturedBody) {
      captured.body = payload;
      return this;
    },
  };
  // jest.fn() satisfies the generic-returning ArgumentsHost methods (their `T`
  // return can't accept a concrete literal). The filter only ever calls
  // switchToHttp().getResponse()/getRequest(); the rest are inert stubs.
  const http = {
    getResponse: jest.fn(() => res),
    getRequest: jest.fn(() => ({ method: 'GET', url: '/test' })),
    getNext: jest.fn(),
  };
  const host = {
    switchToHttp: jest.fn(() => http),
    switchToRpc: jest.fn(),
    switchToWs: jest.fn(),
    getArgs: jest.fn(),
    getArgByIndex: jest.fn(),
    getType: jest.fn(),
  } as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return captured;
}

describe('AllExceptionsFilter', () => {
  it('passes an llm_unavailable body through byte-identical (owns its retryable flag)', () => {
    const res = runFilter(
      new ServiceUnavailableException({ error: 'llm_unavailable', retryable: true }),
    );
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'llm_unavailable', retryable: true });
    expect(res.body).not.toHaveProperty('message');
  });

  it('leaves link_invalid message-less (rules/20: one opaque body for every dead link)', () => {
    const res = runFilter(new HttpException({ error: 'link_invalid' }, HttpStatus.UNAUTHORIZED));
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'link_invalid' });
    expect(res.body).not.toHaveProperty('message');
  });

  it('gives an error-only domain body a message (profile_not_found → { error, message })', () => {
    const res = runFilter(new NotFoundException({ error: 'profile_not_found' }));
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('profile_not_found');
    expect(typeof res.body.message).toBe('string');
    expect(res.body.message!.length).toBeGreaterThan(0);
  });

  it('humanizes the snake_case code when no meaningful message is available', () => {
    // An empty own message forces the humanize fallback for the derived message.
    const res = runFilter(
      new HttpException({ error: 'profile_not_found', message: '' }, HttpStatus.NOT_FOUND),
    );
    expect(res.body).toEqual({ error: 'profile_not_found', message: 'Profile not found' });
  });

  it('keeps an existing message on an error-carrying body', () => {
    const res = runFilter(
      new HttpException(
        { error: 'rate_limited', message: 'Slow down' },
        HttpStatus.TOO_MANY_REQUESTS,
      ),
    );
    expect(res.body).toEqual({ error: 'rate_limited', message: 'Slow down' });
  });
});
