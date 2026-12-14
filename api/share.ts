import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { SharePermissionsSchema } from '../src/lib/schemas';
import { getQueryParam, parseJsonBody } from './_auth';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const CreateShareLinkSchema = z.object({
  projectId: z.string().min(1),
  analysisId: z.string().min(1).optional(),
  label: z.string().trim().min(1).max(160).default('Client review link'),
  expiresInDays: z.number().int().min(1).max(90).default(14),
  permissions: SharePermissionsSchema.default({
    readOnly: false,
    answerQuestions: true,
    approveRequirements: true,
  }),
});

export function createShareHandler(deps: WorkspaceHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    const ctx = await resolveWorkspaceContext(req, res, deps);
    if (!ctx) return;

    try {
      if (req.method === 'GET') {
        const projectId = getQueryParam(req, 'projectId');
        if (!projectId) {
          res
            .status(400)
            .json({ error: 'projectId query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        const links = await ctx.store.listShareLinks(ctx.user.id, projectId);
        res.status(200).json({ links });
        return;
      }

      if (req.method === 'POST') {
        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = CreateShareLinkSchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid share link payload.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }

        const created = await ctx.store.createShareLink(ctx.user, parsed.data.projectId, {
          analysisId: parsed.data.analysisId,
          label: parsed.data.label,
          expiresInDays: parsed.data.expiresInDays,
          permissions: parsed.data.permissions,
        });
        res.status(201).json(created);
        return;
      }

      if (req.method === 'DELETE' || req.method === 'PATCH') {
        const linkId = getQueryParam(req, 'id');
        if (!linkId) {
          res
            .status(400)
            .json({ error: 'Share link id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        const link = await ctx.store.revokeShareLink(ctx.user, linkId);
        res.status(200).json({ link });
        return;
      }

      res.setHeader('Allow', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
    } catch (err) {
      handleStoreError(res, err);
    }
  };
}

export default createShareHandler();
