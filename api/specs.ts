import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import {
  SpecificationDocTypeSchema,
  SpecificationSectionSchema,
  UserStoryItemSchema,
} from '../src/lib/schemas';
import { getQueryParam, parseJsonBody } from './_auth';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const CreateSpecBodySchema = z.object({
  projectId: z.string().min(1),
  docType: SpecificationDocTypeSchema,
  title: z.string().trim().max(200).optional(),
  sourceVersionId: z.string().min(1).optional(),
  baselineId: z.string().min(1).optional(),
});

const UpdateSpecBodySchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  status: z.enum(['draft', 'approved']).optional(),
  sections: z.array(SpecificationSectionSchema).optional(),
  userStories: z.array(UserStoryItemSchema).optional(),
  revisionSummary: z.string().trim().max(300).optional(),
});

export function createSpecsHandler(deps: WorkspaceHandlerDeps = {}) {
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
        const specifications = await ctx.store.listSpecifications(ctx.user.id, projectId);
        res.status(200).json({ specifications });
        return;
      }

      if (req.method === 'POST') {
        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = CreateSpecBodySchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid specification request.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        const specification = await ctx.store.createSpecification(
          ctx.user,
          parsed.data.projectId,
          parsed.data,
        );
        res.status(201).json({ specification });
        return;
      }

      if (req.method === 'PATCH') {
        const id = getQueryParam(req, 'id');
        if (!id) {
          res.status(400).json({ error: 'id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = UpdateSpecBodySchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid specification update.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        const specification = await ctx.store.updateSpecification(ctx.user, id, parsed.data);
        res.status(200).json({ specification });
        return;
      }

      if (req.method === 'DELETE') {
        const id = getQueryParam(req, 'id');
        if (!id) {
          res.status(400).json({ error: 'id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        await ctx.store.deleteSpecification(ctx.user, id);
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

export default createSpecsHandler();
