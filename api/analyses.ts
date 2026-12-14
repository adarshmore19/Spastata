import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { AnalysisResultSchema, ProjectBriefSchema } from '../src/lib/schemas';
import { getQueryParam, parseJsonBody } from './_auth';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const SaveAnalysisSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  result: AnalysisResultSchema,
  editableBrief: ProjectBriefSchema.optional(),
});

const DuplicateAnalysisSchema = z.object({
  action: z.literal('duplicate'),
  analysisId: z.string().min(1),
});

const ReviewSubmissionSchema = z.object({
  action: z.literal('review_submission'),
  submissionId: z.string().min(1),
  versionDescription: z.string().trim().max(300).optional(),
  decisions: z
    .array(
      z.object({
        proposalId: z.string().min(1),
        decision: z.enum(['approved', 'rejected']),
        note: z.string().trim().max(500).optional(),
      }),
    )
    .min(1),
});

const UpdateAnalysisSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  editableBrief: ProjectBriefSchema.optional(),
  result: AnalysisResultSchema.optional(),
  activityType: z
    .enum([
      'requirement_added',
      'requirement_edited',
      'requirement_approved',
      'requirement_rejected',
      'conflict_resolved',
    ])
    .optional(),
  entityId: z.string().min(1).optional(),
});

export function createAnalysesHandler(deps: WorkspaceHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    const ctx = await resolveWorkspaceContext(req, res, deps);
    if (!ctx) return;

    try {
      if (req.method === 'GET') {
        const analysisId = getQueryParam(req, 'id');
        if (!analysisId) {
          res
            .status(400)
            .json({ error: 'Analysis id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        const analysis = await ctx.store.getAnalysis(ctx.user.id, analysisId);
        res.status(200).json({ analysis });
        return;
      }

      if (req.method === 'POST') {
        const body = parseJsonBody(req, res);
        if (!body.ok) return;

        const reviewCheck = ReviewSubmissionSchema.safeParse(body.data);
        if (reviewCheck.success) {
          const outcome = await ctx.store.reviewSubmission(
            ctx.user,
            reviewCheck.data.submissionId,
            reviewCheck.data.decisions,
            reviewCheck.data.versionDescription,
          );
          res.status(200).json(outcome);
          return;
        }

        const dupCheck = DuplicateAnalysisSchema.safeParse(body.data);
        if (dupCheck.success) {
          const analysis = await ctx.store.duplicateAnalysis(ctx.user, dupCheck.data.analysisId);
          res.status(201).json({ analysis });
          return;
        }

        const parsed = SaveAnalysisSchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid analysis payload.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }

        const analysis = await ctx.store.saveAnalysis(ctx.user, parsed.data.projectId, {
          title: parsed.data.title,
          result: parsed.data.result,
          editableBrief: parsed.data.editableBrief,
        });
        res.status(201).json({ analysis });
        return;
      }

      if (req.method === 'PATCH') {
        const analysisId = getQueryParam(req, 'id');
        if (!analysisId) {
          res
            .status(400)
            .json({ error: 'Analysis id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        const body = parseJsonBody(req, res);
        if (!body.ok) return;

        const parsed = UpdateAnalysisSchema.safeParse(body.data);
        if (!parsed.success) {
          res
            .status(400)
            .json({ error: 'Invalid analysis update payload.', code: 'VALIDATION_ERROR' });
          return;
        }

        const analysis = await ctx.store.updateAnalysis(ctx.user, analysisId, parsed.data);
        res.status(200).json({ analysis });
        return;
      }

      if (req.method === 'DELETE') {
        if (ctx.user.isDemo) {
          res.status(403).json({
            error: 'Deleting saved analyses is disabled in public demo mode.',
            code: 'DEMO_RESTRICTED',
          });
          return;
        }
        const analysisId = getQueryParam(req, 'id');
        if (!analysisId) {
          res
            .status(400)
            .json({ error: 'Analysis id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        await ctx.store.deleteAnalysis(ctx.user, analysisId);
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

export default createAnalysesHandler();
