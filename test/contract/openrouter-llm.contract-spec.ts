import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { ConfigService } from '@nestjs/config';
import { AppConfigService } from '../../src/config/config.module';
import { Env } from '../../src/config/env.schema';
import { LlmMessage, LlmUnavailableError } from '../../src/llm/llm.types';
import { OpenRouterClientTuning, OpenRouterLlmClient } from '../../src/llm/openrouter-llm.client';

// Contract tier (docs/ARCHITECTURE.md §9): the real OpenRouterLlmClient against a
// bare node:http server standing in for OpenRouter — no DB, no Nest DI graph. It
// proves the wire contract (Bearer auth, model + json_object response_format),
// that every failure mode (non-2xx, missing choices, malformed body, timeout)
// collapses into a single LlmUnavailableError (rules/30, US-13, D14), and the
// retry policy: transient failures walk the backoff schedule, non-retryable 4xx
// fail immediately. Tests inject short timeouts / zero delays to run fast; the
// single-failure-mode tests pass `retryDelaysMs: []` so they assert the error
// mapping without sitting through the production backoff.

const API_KEY = 'test-openrouter-key';
const MODEL = 'test/model-x';
const MESSAGES: LlmMessage[] = [{ role: 'user', content: 'shawarma sandwich' }];

// The one field the client reads back plus the shape it sends — enough to assert.
interface CompletionRequestBody {
  model?: string;
  temperature?: number;
  response_format?: { type?: string };
  messages?: LlmMessage[];
}

describe('OpenRouterLlmClient (contract)', () => {
  let server: Server | undefined;
  const timers: NodeJS.Timeout[] = [];

  afterEach(async () => {
    for (const timer of timers) {
      clearTimeout(timer);
    }
    timers.length = 0;
    if (server) {
      const running = server;
      server = undefined;
      await new Promise<void>((resolve) => running.close(() => resolve()));
    }
  });

  function makeClient(baseUrl: string, tuning?: OpenRouterClientTuning): OpenRouterLlmClient {
    const config = new AppConfigService(
      new ConfigService<Env, true>({
        LLM_BASE_URL: baseUrl,
        LLM_API_KEY: API_KEY,
        LLM_MODEL: MODEL,
      }),
    );
    return new OpenRouterLlmClient(config, tuning);
  }

  // A client whose LLM credentials are unset (both undefined, as the optional env
  // schema yields when LLM_API_KEY/LLM_MODEL are blank). `overrides` lets a test
  // supply just one of the two to exercise the "either absent" guard.
  function makeKeylessClient(
    baseUrl: string,
    overrides: { LLM_API_KEY?: string; LLM_MODEL?: string } = {},
  ): OpenRouterLlmClient {
    const config = new AppConfigService(
      new ConfigService<Env, true>({ LLM_BASE_URL: baseUrl, ...overrides }),
    );
    return new OpenRouterLlmClient(config);
  }

  async function startServer(
    responder: (req: IncomingMessage, res: ServerResponse) => void,
  ): Promise<string> {
    const created = createServer(responder);
    server = created;
    await new Promise<void>((resolve) => created.listen(0, '127.0.0.1', () => resolve()));
    const address = created.address();
    if (address === null || typeof address === 'string') {
      throw new Error('fake OpenRouter server has no TCP address');
    }
    return `http://127.0.0.1:${address.port}`;
  }

  function readBody(req: IncomingMessage): Promise<string> {
    return new Promise<string>((resolve) => {
      let data = '';
      req.on('data', (chunk: Buffer) => {
        data += chunk.toString();
      });
      req.on('end', () => resolve(data));
    });
  }

  it('POSTs Bearer auth + model + json_object to /chat/completions and returns content', async () => {
    let capturedAuth: string | undefined;
    let capturedUrl: string | undefined;
    let capturedBody: CompletionRequestBody | undefined;

    const baseUrl = await startServer((req, res) => {
      void readBody(req).then((raw) => {
        capturedAuth = req.headers.authorization;
        capturedUrl = req.url;
        capturedBody = JSON.parse(raw) as CompletionRequestBody;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'got it, logging it' } }] }));
      });
    });

    const result = await makeClient(baseUrl).complete(MESSAGES);

    expect(result).toBe('got it, logging it');
    expect(capturedUrl).toBe('/chat/completions');
    expect(capturedAuth).toBe(`Bearer ${API_KEY}`);
    expect(capturedBody?.model).toBe(MODEL);
    expect(capturedBody?.response_format).toEqual({ type: 'json_object' });
    expect(capturedBody?.messages).toEqual(MESSAGES);
  });

  it('collapses a non-2xx response into LlmUnavailableError', async () => {
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(500);
      res.end('upstream boom');
    });

    await expect(
      makeClient(baseUrl, { retryDelaysMs: [] }).complete(MESSAGES),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it('collapses a 2xx body with no choices into LlmUnavailableError', async () => {
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'x', usage: {} }));
    });

    await expect(
      makeClient(baseUrl, { retryDelaysMs: [] }).complete(MESSAGES),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it('collapses a malformed (non-JSON) body into LlmUnavailableError', async () => {
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('definitely not json');
    });

    await expect(
      makeClient(baseUrl, { retryDelaysMs: [] }).complete(MESSAGES),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it('retries a 429 on the backoff schedule and succeeds on a later attempt', async () => {
    let hits = 0;
    const baseUrl = await startServer((_req, res) => {
      hits++;
      if (hits < 3) {
        res.writeHead(429, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'rate limited' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'third time lucky' } }] }));
    });

    const result = await makeClient(baseUrl, { retryDelaysMs: [0, 0, 0] }).complete(MESSAGES);

    expect(result).toBe('third time lucky');
    expect(hits).toBe(3);
  });

  it('does NOT retry a non-retryable 4xx (bad key stays a single request)', async () => {
    let hits = 0;
    const baseUrl = await startServer((_req, res) => {
      hits++;
      res.writeHead(401);
      res.end('bad key');
    });

    await expect(
      makeClient(baseUrl, { retryDelaysMs: [0, 0, 0] }).complete(MESSAGES),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(hits).toBe(1);
  });

  it('gives up after the delay schedule is exhausted', async () => {
    let hits = 0;
    const baseUrl = await startServer((_req, res) => {
      hits++;
      res.writeHead(503);
      res.end('still down');
    });

    await expect(
      makeClient(baseUrl, { retryDelaysMs: [0, 0] }).complete(MESSAGES),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(hits).toBe(3);
  });

  // The unconfigured-boot case (rules/40). ConfigService falls back to
  // process.env, and `dotenv/config` loads real LLM creds from .env, so faithfully
  // simulating "no key" means clearing those two vars for the duration.
  describe('with LLM credentials unset', () => {
    let savedKey: string | undefined;
    let savedModel: string | undefined;

    beforeEach(() => {
      savedKey = process.env.LLM_API_KEY;
      savedModel = process.env.LLM_MODEL;
      delete process.env.LLM_API_KEY;
      delete process.env.LLM_MODEL;
    });

    afterEach(() => {
      if (savedKey === undefined) {
        delete process.env.LLM_API_KEY;
      } else {
        process.env.LLM_API_KEY = savedKey;
      }
      if (savedModel === undefined) {
        delete process.env.LLM_MODEL;
      } else {
        process.env.LLM_MODEL = savedModel;
      }
    });

    it('complete() throws LlmUnavailableError with no HTTP (rules/40, "either missing")', async () => {
      let hit = false;
      const baseUrl = await startServer((_req, res) => {
        hit = true;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'should never run' } }] }));
      });

      // Both absent, and each present-alone: every "either missing" case fails closed.
      await expect(makeKeylessClient(baseUrl).complete(MESSAGES)).rejects.toBeInstanceOf(
        LlmUnavailableError,
      );
      await expect(
        makeKeylessClient(baseUrl, { LLM_API_KEY: API_KEY }).complete(MESSAGES),
      ).rejects.toBeInstanceOf(LlmUnavailableError);
      await expect(
        makeKeylessClient(baseUrl, { LLM_MODEL: MODEL }).complete(MESSAGES),
      ).rejects.toBeInstanceOf(LlmUnavailableError);

      expect(hit).toBe(false);
    });

    it('ping() resolves false with no HTTP', async () => {
      let hit = false;
      const baseUrl = await startServer((_req, res) => {
        hit = true;
        res.writeHead(200);
        res.end();
      });

      await expect(makeKeylessClient(baseUrl).ping()).resolves.toBe(false);
      expect(hit).toBe(false);
    });
  });

  it('aborts a slow response at the timeout and throws LlmUnavailableError', async () => {
    const baseUrl = await startServer((_req, res) => {
      // Respond well after the injected 50ms deadline — the client must abort first.
      const timer = setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ choices: [{ message: { content: 'too late' } }] }));
        }
      }, 1000);
      timers.push(timer);
    });

    await expect(
      makeClient(baseUrl, { timeoutMs: 50, retryDelaysMs: [] }).complete(MESSAGES),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
  });
});
