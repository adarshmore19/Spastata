import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { CreateProjectInputSchema, UpdateProjectInputSchema } from '../src/lib/schemas';
import type { ProjectStatus } from '../src/lib/types';
import { getQueryParam, parseJsonBody } from './_auth';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const DuplicateProjectSchema = z.object({
  action: z.literal('duplicate'),
  projectId: z.string().min(1),
});

export function createProjectsHandler(deps: WorkspaceHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    const ctx = await resolveWorkspaceContext(req, res, deps);
    if (!ctx) return;

    try {
      if (req.method === 'GET') {
        const projectId = getQueryParam(req, 'id');
        if (projectId) {
          const detail = await ctx.store.getProjectWorkspace(ctx.user.id, projectId);
          res.status(200).json(detail);
          return;
        }

        const rawStatus = getQueryParam(req, 'status');
        const status =
          rawStatus === 'draft' ||
          rawStatus === 'active' ||
          rawStatus === 'completed' ||
          rawStatus === 'archived' ||
          rawStatus === 'recent'
            ? (rawStatus as ProjectStatus | 'recent')
            : undefined;
        const search = getQueryParam(req, 'search');
        const rawSort = getQueryParam(req, 'sort');
        const sort =
          rawSort === 'created' || rawSort === 'name' || rawSort === 'updated'
            ? rawSort
            : 'updated';

        const projects = await ctx.store.listProjects(ctx.user.id, { status, search, sort });
        res.status(200).json({ projects });
        return;
      }

      if (req.method === 'POST') {
        const body = parseJsonBody(req, res);
        if (!body.ok) return;

        const dupCheck = DuplicateProjectSchema.safeParse(body.data);
        if (dupCheck.success) {
          const project = await ctx.store.duplicateProject(ctx.user, dupCheck.data.projectId);
          res.status(201).json({ project });
          return;
        }

        const parsed = CreateProjectInputSchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid project payload.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }

        const project = await ctx.store.createProject(ctx.user, parsed.data);
        res.status(201).json({ project });
        return;
      }

      if (req.method === 'PATCH') {
        const projectId = getQueryParam(req, 'id');
        if (!projectId) {
          res
            .status(400)
            .json({ error: 'Project id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = UpdateProjectInputSchema.safeParse(body.data);
        if (!parsed.success) {
          res
            .status(400)
            .json({ error: 'Invalid project update payload.', code: 'VALIDATION_ERROR' });
          return;
        }

        const project = await ctx.store.updateProject(ctx.user, projectId, parsed.data);
        res.status(200).json({ project });
        return;
      }

      if (req.method === 'DELETE') {
        if (ctx.user.isDemo) {
          res.status(403).json({
            error:
              'Deleting projects is disabled in public demo mode. Use Reset Demo to restore defaults.',
            code: 'DEMO_RESTRICTED',
          });
          return;
        }
        const projectId = getQueryParam(req, 'id');
        if (!projectId) {
          res
            .status(400)
            .json({ error: 'Project id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        await ctx.store.deleteProject(ctx.user, projectId);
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

export default createProjectsHandler();
