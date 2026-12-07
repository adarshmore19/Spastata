import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createAnalyzeRequestSchema } from '../src/lib/schemas';
import { AIService } from '../src/services/ai/AIService';
import { GeminiProvider } from '../src/services/ai/providers/GeminiProvider';
import { OpenAIProvider } from '../src/services/ai/providers/OpenAIProvider';
import { runAnalysisPipeline } from '../src/services/analysis/analysisPipeline';
import { getServerEnv, type ServerEnv } from './_env';
import { checkRateLimit, type RateLimitDecision, type RateLimitParams } from './_rateLimit';

export interface AnalyzeHandlerDeps {
  env?: ServerEnv;
  fetchImpl?: typeof fetch;
  rateLimitFn?: (params: RateLimitParams) => Promise<RateLimitDecision>;
}

function extractClientIp(req: VercelRequest): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]?.trim() ?? 'unknown';
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  return 'unknown';
}

function logSafeObservability(payload: Record<string, unknown>): void {
  // Structured metadata only: never log request text, API keys, or full model payloads.
  console.info(JSON.stringify(payload));
}

export function createAnalyzeHandler(deps: AnalyzeHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'OPTIONS') {
      res.setHeader('Allow', 'POST, OPTIONS');
      res.status(204).end();
      return;
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS');
      res.status(405).json({
        error: 'Method not allowed. Use POST.',
        code: 'METHOD_NOT_ALLOWED',
      });
      return;
    }

    let env: ServerEnv;
    try {
      env = deps.env ?? getServerEnv();
    } catch {
      res.status(500).json({
        error: 'Server environment configuration is invalid.',
        code: 'SERVER_CONFIG_ERROR',
      });
      return;
    }

    const rateLimiter = deps.rateLimitFn ?? checkRateLimit;
    const rateDecision = await rateLimiter({
      clientIp: extractClientIp(req),
      limitPerMinute: env.ANALYZE_RATE_LIMIT_RPM,
      redisUrl: env.UPSTASH_REDIS_REST_URL,
      redisToken: env.UPSTASH_REDIS_REST_TOKEN,
      fetchImpl: deps.fetchImpl,
    });

    res.setHeader('X-RateLimit-Limit', String(rateDecision.limit));
    res.setHeader('X-RateLimit-Remaining', String(rateDecision.remaining));
    res.setHeader('X-RateLimit-Scope', rateDecision.scope);

    if (!rateDecision.allowed) {
      res.status(429).json({
        error: 'Too many analysis requests. Please wait a minute and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    let rawBody: unknown = req.body;
    if (typeof rawBody === 'string') {
      try {
        rawBody = JSON.parse(rawBody);
      } catch {
        res.status(400).json({
          error: 'Malformed JSON payload.',
          code: 'MALFORMED_JSON',
        });
        return;
      }
    }

    const requestSchema = createAnalyzeRequestSchema(env.ANALYZE_MAX_INPUT_CHARS);
    const parsed = requestSchema.safeParse(rawBody);

    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid request payload.',
        code: 'VALIDATION_ERROR',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const aiService = env.AI_API_KEY
      ? new AIService(
          env.AI_PROVIDER === 'gemini'
            ? new GeminiProvider({
                apiKey: env.AI_API_KEY,
                model: env.AI_MODEL,
                baseUrl: env.AI_BASE_URL,
                timeoutMs: env.AI_TIMEOUT_MS,
                fetchImpl: deps.fetchImpl,
              })
            : new OpenAIProvider({
                apiKey: env.AI_API_KEY,
                model: env.AI_MODEL,
                baseUrl: env.AI_BASE_URL,
                timeoutMs: env.AI_TIMEOUT_MS,
                providerName: env.AI_PROVIDER,
                fetchImpl: deps.fetchImpl,
              }),
        )
      : null;

    const result = await runAnalysisPipeline(parsed.data.text, parsed.data.projectType ?? 'other', {
      aiService,
      providerName: env.AI_API_KEY ? env.AI_PROVIDER : 'none',
      modelName: env.AI_API_KEY ? env.AI_MODEL : 'rules-only',
    });

    logSafeObservability({
      event: 'analyze_completed',
      projectType: result.projectType,
      reviewLevel: result.reviewLevel,
      observability: result.observability,
      quoteVerification: result.verification,
      rateLimitScope: rateDecision.scope,
    });

    res.status(200).json(result);
  };
}

export default createAnalyzeHandler();
