import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { compareBriefVersions } from '../rules/versionDiff';
import {
  ContradictionFindingSchema,
  MissingDecisionSchema,
  ProjectBriefSchema,
  RequirementSchema,
} from '../src/lib/schemas';
import { getQueryParam, parseJsonBody } from './_auth';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const CreateVersionSchema = z.object({
  projectId: z.string().min(1),
  analysisId: z.string().min(1).optional(),
  parentVersionId: z.string().min(1).optional(),
  description: z.string().trim().min(1, 'Version description is required.').max(300),
  approvalStatus: z.enum(['draft', 'approved']).default('draft'),
  briefSnapshot: ProjectBriefSchema,
  requirementSnapshot: z.array(RequirementSchema),
  missingSnapshot: z.array(MissingDecisionSchema).default([]),
  conflictSnapshot: z.array(ContradictionFindingSchema).default([]),
});

export function createVersionsHandler(deps: WorkspaceHandlerDeps = {}) {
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

        const versions = await ctx.store.listVersions(ctx.user.id, projectId);
        const fromId = getQueryParam(req, 'from');
        const toId = getQueryParam(req, 'to');

        if (fromId && toId) {
          const fromVersion = versions.find((v) => v.id === fromId);
          const toVersion = versions.find((v) => v.id === toId);
          if (!fromVersion || !toVersion) {
            res.status(404).json({ error: 'Version not found for comparison.', code: 'NOT_FOUND' });
            return;
          }
          res.status(200).json({
            versions,
            diff: compareBriefVersions(fromVersion, toVersion),
          });
          return;
        }

        res.status(200).json({ versions });
        return;
      }

      if (req.method === 'POST') {
        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = CreateVersionSchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid version payload.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }

        const version = await ctx.store.createVersion(ctx.user, parsed.data.projectId, {
          analysisId: parsed.data.analysisId,
          parentVersionId: parsed.data.parentVersionId,
          description: parsed.data.description,
          approvalStatus: parsed.data.approvalStatus,
          briefSnapshot: parsed.data.briefSnapshot,
          requirementSnapshot: parsed.data.requirementSnapshot,
          missingSnapshot: parsed.data.missingSnapshot,
          conflictSnapshot: parsed.data.conflictSnapshot,
        });
        res.status(201).json({ version });
        return;
      }

      if (req.method === 'PATCH' || req.method === 'PUT' || req.method === 'DELETE') {
        res.status(405).json({
          error: 'Brief versions are immutable. Create a new revision instead.',
          code: 'IMMUTABLE_VERSION',
        });
        return;
      }

      res.setHeader('Allow', 'GET, POST, OPTIONS');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
    } catch (err) {
      handleStoreError(res, err);
    }
  };
}

export default createVersionsHandler();
