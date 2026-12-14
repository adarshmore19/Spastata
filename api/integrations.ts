import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { IntegrationProviderSchema } from '../src/lib/schemas';
import { extractClientIp, getQueryParam, parseJsonBody } from './_auth';
import { getServerEnv } from './_env';
import { verifyWebhookHmacSha256 } from './_integrations';
import { checkRateLimit, type RateLimitDecision, type RateLimitParams } from './_rateLimit';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const ConnectIntegrationSchema = z.object({
  action: z.literal('connect'),
  projectId: z.string().min(1),
  provider: IntegrationProviderSchema,
  accountIdentity: z.string().trim().min(1).max(200),
  externalResourceId: z.string().trim().min(1).max(200),
  externalResourceLabel: z.string().trim().max(200).optional(),
  permissionScope: z.array(z.string().trim().min(1)).max(15).optional(),
  secretToken: z.string().trim().min(4).max(1_000),
  notificationPrefs: z
    .object({
      clientResponses: z.boolean(),
      pendingApprovals: z.boolean(),
      approvedScopeChanges: z.boolean(),
      briefVersions: z.boolean(),
      projectUpdates: z.boolean(),
    })
    .optional(),
});

const RevokeIntegrationSchema = z.object({
  action: z.literal('revoke'),
  integrationId: z.string().min(1),
});

const PushStoriesSchema = z.object({
  action: z.literal('push_stories'),
  projectId: z.string().min(1),
  integrationId: z.string().min(1),
  specId: z.string().min(1),
  storyIds: z.array(z.string().min(1)).min(1).max(50),
  confirmedPush: z.boolean(),
});

const SyncIntegrationSchema = z.object({
  action: z.literal('sync_statuses'),
  integrationId: z.string().min(1),
});

const NotifySlackSchema = z.object({
  action: z.literal('notify_slack'),
  projectId: z.string().min(1),
  eventTitle: z.string().trim().min(1).max(160),
  summaryText: z.string().trim().min(1).max(1_000),
});

const MarkNotificationReadSchema = z.object({
  action: z.literal('mark_notification_read'),
  notificationId: z.string().min(1),
});

const IntegrationsPostSchema = z.discriminatedUnion('action', [
  ConnectIntegrationSchema,
  RevokeIntegrationSchema,
  PushStoriesSchema,
  SyncIntegrationSchema,
  NotifySlackSchema,
  MarkNotificationReadSchema,
]);

export interface IntegrationsHandlerDeps extends WorkspaceHandlerDeps {
  fetchImpl?: typeof fetch;
  rateLimitFn?: (params: RateLimitParams) => Promise<RateLimitDecision>;
}

export function createIntegrationsHandler(deps: IntegrationsHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    // Public signed webhook verification path
    const webhookAction = getQueryParam(req, 'action');
    if (req.method === 'POST' && webhookAction === 'webhook') {
      res.setHeader('Cache-Control', 'no-store');
      const env = deps.env ?? getServerEnv();
      const sig =
        (typeof req.headers?.['x-hub-signature-256'] === 'string' &&
          req.headers['x-hub-signature-256']) ||
        (typeof req.headers?.['x-spastata-signature'] === 'string' &&
          req.headers['x-spastata-signature']) ||
        '';
      const rawText = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
      const secret = env.INTEGRATION_WEBHOOK_SECRET ?? '';
      if (!secret || !verifyWebhookHmacSha256(secret, rawText, sig)) {
        res.status(401).json({
          error: 'Invalid or missing webhook HMAC signature.',
          code: 'INVALID_WEBHOOK_SIG',
        });
        return;
      }
      res.status(200).json({ verified: true, receivedAt: new Date().toISOString() });
      return;
    }

    const ctx = await resolveWorkspaceContext(req, res, deps);
    if (!ctx) return;

    try {
      if (req.method === 'GET') {
        const action = getQueryParam(req, 'action');
        if (action === 'notifications') {
          const notifications = await ctx.store.listNotifications(ctx.user.id);
          res.status(200).json({ notifications });
          return;
        }
        if (action === 'search') {
          const q = getQueryParam(req, 'q') ?? '';
          const results = await ctx.store.globalSearch(ctx.user.id, q);
          res.status(200).json({ results });
          return;
        }
        const projectId = getQueryParam(req, 'projectId');
        if (!projectId) {
          res
            .status(400)
            .json({ error: 'projectId query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        const state = await ctx.store.listIntegrations(ctx.user.id, projectId);
        res.status(200).json(state);
        return;
      }

      if (req.method === 'POST') {
        const env = deps.env ?? getServerEnv();
        const rateLimiter = deps.rateLimitFn ?? checkRateLimit;
        const rate = await rateLimiter({
          clientIp: extractClientIp(req),
          limitPerMinute: env.ANALYZE_RATE_LIMIT_RPM,
          redisUrl: env.UPSTASH_REDIS_REST_URL,
          redisToken: env.UPSTASH_REDIS_REST_TOKEN,
          fetchImpl: deps.fetchImpl,
        });
        if (!rate.allowed) {
          res.status(429).json({ error: 'Rate limit exceeded.', code: 'RATE_LIMITED' });
          return;
        }

        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = IntegrationsPostSchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid integration payload.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }

        const data = parsed.data;
        if (ctx.user.isDemo && data.action !== 'mark_notification_read') {
          res.status(403).json({
            error:
              'Connecting or dispatching external third-party integrations is disabled in public demo mode.',
            code: 'DEMO_RESTRICTED',
          });
          return;
        }
        if (data.action === 'connect') {
          const connection = await ctx.store.connectIntegration(ctx.user, data.projectId, data);
          res.status(201).json({ connection });
          return;
        }
        if (data.action === 'revoke') {
          const connection = await ctx.store.revokeIntegration(ctx.user, data.integrationId);
          res.status(200).json({ connection });
          return;
        }
        if (data.action === 'push_stories') {
          const outcome = await ctx.store.pushStoriesToIntegration(ctx.user, data.projectId, {
            ...data,
            fetchImpl: deps.fetchImpl,
          });
          res.status(200).json(outcome);
          return;
        }
        if (data.action === 'sync_statuses') {
          const outcome = await ctx.store.syncIntegrationStatuses(
            ctx.user,
            data.integrationId,
            deps.fetchImpl,
          );
          res.status(200).json(outcome);
          return;
        }
        if (data.action === 'notify_slack') {
          await ctx.store.sendSlackUpdate(ctx.user, data.projectId, {
            eventTitle: data.eventTitle,
            summaryText: data.summaryText,
            fetchImpl: deps.fetchImpl,
          });
          res.status(200).json({ sent: true });
          return;
        }
        if (data.action === 'mark_notification_read') {
          await ctx.store.markNotificationRead(ctx.user.id, data.notificationId);
          res.status(200).json({ read: true });
          return;
        }
      }

      res.setHeader('Allow', 'GET, POST, OPTIONS');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
    } catch (err) {
      handleStoreError(res, err);
    }
  };
}

export default createIntegrationsHandler();
