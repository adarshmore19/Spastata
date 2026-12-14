import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { DemoPersonaSchema } from '../src/lib/schemas';
import { DEMO_CLIENT_PORTAL_TOKEN } from '../rules/demoFixtures';
import {
  extractClientIp,
  issueDemoSessionToken,
  parseJsonBody,
  resolveDemoSigningSecret,
  setNoStoreHeaders,
} from './_auth';
import {
  getOrCreateDemoWorkspaceStore,
  resetDemoClientPortalStore,
  resetDemoWorkspaceStore,
} from './_demoStore';
import { getServerEnv } from './_env';
import { checkRateLimit, type RateLimitDecision, type RateLimitParams } from './_rateLimit';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const UpdateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  avatarUrl: z.string().url().nullable().optional(),
});

const AuthPostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('start_demo'),
    persona: DemoPersonaSchema,
  }),
  z.object({
    action: z.literal('reset_demo'),
  }),
]);

export interface AuthHandlerDeps extends WorkspaceHandlerDeps {
  fetchImpl?: typeof fetch;
  rateLimitFn?: (params: RateLimitParams) => Promise<RateLimitDecision>;
}

export function createAuthHandler(deps: AuthHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (req.method === 'POST') {
      setNoStoreHeaders(res);
      const body = parseJsonBody(req, res);
      if (!body.ok) return;

      const parsed = AuthPostSchema.safeParse(body.data);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid auth action payload.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      if (parsed.data.action === 'start_demo') {
        let env;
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
        const rate = await rateLimiter({
          clientIp: extractClientIp(req),
          limitPerMinute: env.ANALYZE_RATE_LIMIT_RPM,
          redisUrl: env.UPSTASH_REDIS_REST_URL,
          redisToken: env.UPSTASH_REDIS_REST_TOKEN,
          fetchImpl: deps.fetchImpl,
        });
        if (!rate.allowed) {
          res.status(429).json({
            error: 'Too many demo session requests. Please wait a minute and try again.',
            code: 'RATE_LIMITED',
          });
          return;
        }

        const secret = resolveDemoSigningSecret(env);
        const issued = issueDemoSessionToken(parsed.data.persona, secret);
        const demoStore =
          deps.store !== undefined && deps.store !== null
            ? deps.store
            : await getOrCreateDemoWorkspaceStore(
                issued.user.demoSessionId ?? 'seed',
                parsed.data.persona,
              );
        const profile = await demoStore.getOrCreateProfile(issued.user);

        res.status(200).json({
          token: issued.token,
          expiresAt: issued.expiresAt,
          profile,
          initialPortalToken:
            parsed.data.persona === 'client' ? DEMO_CLIENT_PORTAL_TOKEN : undefined,
        });
        return;
      }

      // action === 'reset_demo' requires an active demo bearer token
      const ctx = await resolveWorkspaceContext(req, res, deps);
      if (!ctx) return;

      if (!ctx.user.isDemo || !ctx.user.demoPersona || !ctx.user.demoSessionId) {
        res.status(403).json({
          error: 'Only active demo sessions can be reset with this action.',
          code: 'DEMO_RESTRICTED',
        });
        return;
      }

      const freshStore = await resetDemoWorkspaceStore(
        ctx.user.demoSessionId,
        ctx.user.demoPersona,
      );
      if (ctx.user.demoPersona === 'client') {
        await resetDemoClientPortalStore();
      }
      const profile = await freshStore.getOrCreateProfile(ctx.user);
      res.status(200).json({ reset: true, profile });
      return;
    }

    const ctx = await resolveWorkspaceContext(req, res, deps);
    if (!ctx) return;

    try {
      if (req.method === 'GET') {
        const profile = await ctx.store.getOrCreateProfile(ctx.user);
        res.status(200).json({ profile });
        return;
      }

      if (req.method === 'PATCH') {
        if (ctx.user.isDemo) {
          res.status(403).json({
            error: 'Demo accounts cannot modify profile credentials or security settings.',
            code: 'DEMO_RESTRICTED',
          });
          return;
        }
        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = UpdateProfileSchema.safeParse(body.data);
        if (!parsed.success) {
          res
            .status(400)
            .json({ error: 'Invalid profile update payload.', code: 'VALIDATION_ERROR' });
          return;
        }
        await ctx.store.getOrCreateProfile(ctx.user);
        const profile = await ctx.store.updateProfile(ctx.user.id, parsed.data);
        res.status(200).json({ profile });
        return;
      }

      if (req.method === 'DELETE') {
        if (ctx.user.isDemo) {
          res.status(403).json({
            error: 'Shared public demo accounts cannot be deleted.',
            code: 'DEMO_RESTRICTED',
          });
          return;
        }
        await ctx.store.deleteAccount(ctx.user.id);
        res.status(200).json({ deleted: true });
        return;
      }

      res.setHeader('Allow', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
    } catch (err) {
      handleStoreError(res, err);
    }
  };
}

export default createAuthHandler();
