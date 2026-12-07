import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalysisResultSchema } from '../../src/lib/schemas';
import { getServerEnv, requireAiApiKey } from '../../api/_env';
import { checkRateLimit } from '../../api/_rateLimit';
import { createAnalyzeHandler } from '../../api/analyze';

function createMockResponse() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: unknown;

  const res = {
    setHeader(name: string, value: string) {
      headers[name] = value;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(body: unknown) {
      jsonBody = body;
      return res;
    },
  } as unknown as VercelResponse;

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => jsonBody,
    getHeaders: () => headers,
  };
}

describe('api/_env', () => {
  it('provides safe defaults when optional env vars are omitted or blank', () => {
    const env = getServerEnv({ AI_API_KEY: '' });
    expect(env.AI_PROVIDER).toBe('openai');
    expect(env.AI_MODEL).toBe('gpt-4o-mini');
    expect(env.AI_API_KEY).toBeUndefined();
    expect(env.ANALYZE_MAX_INPUT_CHARS).toBe(10_000);
    expect(() => requireAiApiKey(env)).toThrow(/AI_API_KEY/);

    const geminiEnv = getServerEnv({ AI_PROVIDER: 'gemini', AI_API_KEY: '' });
    expect(geminiEnv.AI_MODEL).toBe('gemini-3.5-flash-lite');
    expect(geminiEnv.AI_BASE_URL).toBe('https://generativelanguage.googleapis.com/v1beta');
  });

  it('rejects invalid AI_PROVIDER values', () => {
    expect(() => getServerEnv({ AI_PROVIDER: 'unknown-provider' })).toThrow();
  });
});

describe('api/_rateLimit', () => {
  it('uses shared Upstash Redis REST pipeline when configured and hashes client identifier', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify([{ result: 21 }, { result: 1 }]), { status: 200 }),
      );

    const decision = await checkRateLimit({
      clientIp: '203.0.113.42',
      limitPerMinute: 20,
      redisUrl: 'https://example-redis.upstash.io',
      redisToken: 'secret-token',
      fetchImpl: fetchMock,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.scope).toBe('distributed-redis');
    const calledBody = String(fetchMock.mock.calls[0]?.[1]?.body ?? '');
    expect(calledBody).not.toContain('203.0.113.42');
  });
});

describe('api/analyze', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-POST requests with 405', async () => {
    const handler = createAnalyzeHandler();
    const mock = createMockResponse();
    await handler({ method: 'GET', headers: {} } as VercelRequest, mock.res);

    expect(mock.getStatus()).toBe(405);
    expect(mock.getHeaders().Allow).toBe('POST, OPTIONS');
  });

  it('rejects malformed string JSON bodies with 400', async () => {
    const handler = createAnalyzeHandler({ env: getServerEnv({}) });
    const mock = createMockResponse();
    await handler(
      { method: 'POST', headers: {}, body: '{invalid json' } as unknown as VercelRequest,
      mock.res,
    );

    expect(mock.getStatus()).toBe(400);
    expect(mock.getBody()).toMatchObject({ code: 'MALFORMED_JSON' });
  });

  it('rejects empty or oversized request text with 400', async () => {
    const handler = createAnalyzeHandler({ env: getServerEnv({ ANALYZE_MAX_INPUT_CHARS: '50' }) });

    const emptyMock = createMockResponse();
    await handler(
      { method: 'POST', headers: {}, body: { text: '   ' } } as VercelRequest,
      emptyMock.res,
    );
    expect(emptyMock.getStatus()).toBe(400);

    const longMock = createMockResponse();
    await handler(
      { method: 'POST', headers: {}, body: { text: 'a'.repeat(51) } } as VercelRequest,
      longMock.res,
    );
    expect(longMock.getStatus()).toBe(400);
  });

  it('returns 429 when rate limiter denies the request', async () => {
    const handler = createAnalyzeHandler({
      env: getServerEnv({}),
      rateLimitFn: async () => ({
        allowed: false,
        remaining: 0,
        limit: 20,
        scope: 'distributed-redis',
      }),
    });

    const mock = createMockResponse();
    await handler(
      { method: 'POST', headers: {}, body: { text: 'Build a 5-page website.' } } as VercelRequest,
      mock.res,
    );
    expect(mock.getStatus()).toBe(429);
  });

  it('falls back to rules_only (200) when AI_API_KEY is not configured', async () => {
    const logSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const handler = createAnalyzeHandler({
      env: getServerEnv({ AI_API_KEY: '' }),
      rateLimitFn: async () => ({
        allowed: true,
        remaining: 19,
        limit: 20,
        scope: 'instance-fallback',
      }),
    });

    const mock = createMockResponse();
    const secretClientText = 'Build a 5-page React website for Project SecretApollo.';
    await handler(
      {
        method: 'POST',
        headers: {},
        body: { text: secretClientText, projectType: 'website' },
      } as VercelRequest,
      mock.res,
    );

    expect(mock.getStatus()).toBe(200);
    const parsed = AnalysisResultSchema.safeParse(mock.getBody());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.reviewLevel).toBe('rules_only');
      expect(parsed.data.observability?.fallbackUsed).toBe(true);
    }

    // Ensure original client text is never logged in observability output
    const loggedStrings = logSpy.mock.calls.flat().map(String).join(' ');
    expect(loggedStrings).not.toContain('SecretApollo');
  });

  it('returns reviewLevel full (200) when AI extraction succeeds with verified quotes', async () => {
    const apiKey = 'sk-test-secret-do-not-log';
    const logSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: [
                    {
                      label: 'Client provides brand photos',
                      quote: 'Client provides brand photos',
                      candidateCategory: 'explicit',
                      category: 'responsibility',
                      reason: 'Explicitly stated.',
                    },
                  ],
                  context: { projectType: 'website', summary: 'Advisory' },
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const handler = createAnalyzeHandler({
      env: getServerEnv({ AI_API_KEY: apiKey, AI_PROVIDER: 'openai', AI_MODEL: 'gpt-4o-mini' }),
      fetchImpl: fetchMock,
      rateLimitFn: async () => ({
        allowed: true,
        remaining: 19,
        limit: 20,
        scope: 'distributed-redis',
      }),
    });

    const mock = createMockResponse();
    await handler(
      {
        method: 'POST',
        headers: {},
        body: {
          text: 'Build a 5-page website. Client provides brand photos.',
          projectType: 'website',
        },
      } as VercelRequest,
      mock.res,
    );

    expect(mock.getStatus()).toBe(200);
    const parsed = AnalysisResultSchema.safeParse(mock.getBody());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.reviewLevel).toBe('full');
      expect(
        parsed.data.requirements.some((r) => r.sourceQuote === 'Client provides brand photos'),
      ).toBe(true);
    }

    const loggedStrings = logSpy.mock.calls.flat().map(String).join(' ');
    expect(loggedStrings).not.toContain(apiKey);
    expect(loggedStrings).not.toContain('Client provides brand photos');
  });

  it('routes AI_PROVIDER=gemini through GeminiProvider and returns reviewLevel full', async () => {
    const apiKey = 'AQ.TestMockKeyDoNotLog';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      items: [
                        {
                          label: 'Client provides brand photos',
                          quote: 'Client provides brand photos',
                          candidateCategory: 'explicit',
                          category: 'responsibility',
                          reason: 'Explicitly stated.',
                        },
                      ],
                      context: { projectType: 'website', summary: 'Advisory' },
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const handler = createAnalyzeHandler({
      env: getServerEnv({ AI_API_KEY: apiKey, AI_PROVIDER: 'gemini' }),
      fetchImpl: fetchMock,
      rateLimitFn: async () => ({
        allowed: true,
        remaining: 19,
        limit: 20,
        scope: 'instance-fallback',
      }),
    });

    const mock = createMockResponse();
    await handler(
      {
        method: 'POST',
        headers: {},
        body: {
          text: 'Build a 5-page website. Client provides brand photos.',
          projectType: 'website',
        },
      } as VercelRequest,
      mock.res,
    );

    expect(mock.getStatus()).toBe(200);
    const parsed = AnalysisResultSchema.safeParse(mock.getBody());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.reviewLevel).toBe('full');
      expect(parsed.data.observability?.provider).toBe('gemini');
    }
  });
});
