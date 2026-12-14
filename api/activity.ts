import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getQueryParam } from './_auth';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

export function createActivityHandler(deps: WorkspaceHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    const ctx = await resolveWorkspaceContext(req, res, deps);
    if (!ctx) return;

    try {
      if (req.method === 'GET') {
        const projectId = getQueryParam(req, 'projectId');
        const events = await ctx.store.listActivity(ctx.user.id, projectId);
        res.status(200).json({ events });
        return;
      }

      if (req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
        res.status(405).json({
          error: 'Activity events are strictly append-only.',
          code: 'APPEND_ONLY_ACTIVITY',
        });
        return;
      }

      res.setHeader('Allow', 'GET, OPTIONS');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
    } catch (err) {
      handleStoreError(res, err);
    }
  };
}

export default createActivityHandler();
