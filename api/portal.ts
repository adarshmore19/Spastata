import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ClientPortalViewSchema, ClientSubmissionInputSchema } from '../src/lib/schemas';
import { DEMO_CLIENT_PORTAL_TOKEN } from '../rules/demoFixtures';
import { extractClientIp, getQueryParam, parseJsonBody, setNoStoreHeaders } from './_auth';
import { getDemoClientPortalStore } from './_demoStore';
import { getServerEnv, type ServerEnv } from './_env';
import { checkRateLimit, type RateLimitDecision, type RateLimitParams } from './_rateLimit';
import { handleStoreError, resolveProductionStore, type WorkspaceStore } from './_workspaceStore';

export interface PortalHandlerDeps {
  env?: ServerEnv;
  store?: WorkspaceStore | null;
  fetchImpl?: typeof fetch;
  rateLimitFn?: (params: RateLimitParams) => Promise<RateLimitDecision>;
}

export function createPortalHandler(deps: PortalHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    setNoStoreHeaders(res);

    if (req.method === 'OPTIONS') {
      res.setHeader('Allow', 'GET, POST, OPTIONS');
      res.status(204).end();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST, OPTIONS');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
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
      limitPerMinute: env.PORTAL_RATE_LIMIT_RPM,
      redisUrl: env.UPSTASH_REDIS_REST_URL,
      redisToken: env.UPSTASH_REDIS_REST_TOKEN,
      fetchImpl: deps.fetchImpl,
    });
    res.setHeader('X-RateLimit-Limit', String(rateDecision.limit));
    res.setHeader('X-RateLimit-Remaining', String(rateDecision.remaining));
    res.setHeader('X-RateLimit-Scope', rateDecision.scope);

    if (!rateDecision.allowed) {
      res.status(429).json({
        error: 'Too many client portal requests. Please wait a minute and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const rawToken = getQueryParam(req, 'token');
    if (!rawToken || rawToken.trim().length < 16) {
      res.status(400).json({ error: 'A valid share token is required.', code: 'BAD_REQUEST' });
      return;
    }

    const trimmedToken = rawToken.trim();
    const store =
      deps.store !== undefined
        ? deps.store
        : trimmedToken === DEMO_CLIENT_PORTAL_TOKEN
          ? await getDemoClientPortalStore()
          : resolveProductionStore();

    if (!store) {
      res.status(503).json({
        error: 'Client portal storage is not configured on the server.',
        code: 'WORKSPACE_UNCONFIGURED',
      });
      return;
    }

    try {
      if (req.method === 'GET') {
        const portalView = await store.getPortalByToken(trimmedToken);
        res.status(200).json({ portal: ClientPortalViewSchema.parse(portalView) });
        return;
      }

      const body = parseJsonBody(req, res);
      if (!body.ok) return;

      const parsed = ClientSubmissionInputSchema.safeParse(body.data);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid submission payload.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const submission = await store.submitPortalResponse(trimmedToken, parsed.data);
      res.status(201).json({
        submissionId: submission.id,
        status: submission.status,
        proposalCount: submission.proposals.length,
        createdAt: submission.createdAt,
      });
    } catch (err) {
      handleStoreError(res, err);
    }
  };
}

export default createPortalHandler();
