import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { analyzeRequest } from '../rules/analyzer';
import { MAX_DOCUMENT_BYTES, parseUploadedDocument } from '../rules/documentParser';
import { applyOcrConfidenceSafeguards, type PdfOcrProvider } from '../rules/ocrProvider';
import { ProjectTypeSchema } from '../src/lib/schemas';
import { getQueryParam, parseJsonBody } from './_auth';
import { getServerEnv } from './_env';
import { createServerOcrProviderFromEnv } from './_ocrProvider';
import { checkRateLimit, type RateLimitDecision, type RateLimitParams } from './_rateLimit';
import {
  handleStoreError,
  resolveWorkspaceContext,
  type WorkspaceHandlerDeps,
} from './_workspaceStore';

const UploadDocumentBodySchema = z.object({
  projectId: z.string().min(1),
  documentId: z.string().min(1).optional(),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(160).optional(),
  contentBase64: z
    .string()
    .min(1)
    .max(Math.ceil(MAX_DOCUMENT_BYTES * 1.4)),
});

const EphemeralPdfIngestSchema = z.object({
  mode: z.literal('ephemeral_pdf_ingest'),
  projectType: ProjectTypeSchema.default('website'),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(160).optional(),
  contentBase64: z
    .string()
    .min(1)
    .max(Math.ceil(MAX_DOCUMENT_BYTES * 1.4)),
});

export interface DocumentsHandlerDeps extends WorkspaceHandlerDeps {
  ocrProvider?: PdfOcrProvider | null;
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

export function createDocumentsHandler(deps: DocumentsHandlerDeps = {}) {
  return async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
    if (req.method === 'POST') {
      const preBody = parseJsonBody(req, res);
      if (!preBody.ok) return;

      const ephCheck = EphemeralPdfIngestSchema.safeParse(preBody.data);
      if (ephCheck.success) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        try {
          const env = deps.env ?? getServerEnv();
          const rateLimiter = deps.rateLimitFn ?? checkRateLimit;
          const decision = await rateLimiter({
            clientIp: extractClientIp(req),
            limitPerMinute: env.ANALYZE_RATE_LIMIT_RPM,
            redisUrl: env.UPSTASH_REDIS_REST_URL,
            redisToken: env.UPSTASH_REDIS_REST_TOKEN,
            fetchImpl: deps.fetchImpl,
          });
          res.setHeader('X-RateLimit-Limit', String(decision.limit));
          res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
          res.setHeader('X-RateLimit-Scope', decision.scope);
          if (!decision.allowed) {
            res.status(429).json({
              error: 'Too many document OCR requests. Please wait a minute and try again.',
              code: 'RATE_LIMITED',
            });
            return;
          }

          const bytes = new Uint8Array(Buffer.from(ephCheck.data.contentBase64, 'base64'));
          const ocrProvider =
            deps.ocrProvider !== undefined
              ? deps.ocrProvider
              : await createServerOcrProviderFromEnv(env, deps.fetchImpl);

          const parsed = await parseUploadedDocument({
            fileName: ephCheck.data.fileName,
            mimeType: ephCheck.data.mimeType,
            bytes,
            ocrProvider,
            ocrDpi: env.OCR_DPI,
            ocrTimeoutMs: env.OCR_TIMEOUT_MS,
            ocrMaxPages: env.OCR_MAX_PAGES,
          });
          const rawAnalysis = analyzeRequest(parsed.extractedText, ephCheck.data.projectType);
          const analysisSummary = applyOcrConfidenceSafeguards(
            rawAnalysis,
            parsed.segments,
            parsed.extractionMetadata,
          );

          res.status(200).json({
            ephemeral: true,
            parsed,
            analysisSummary,
          });
          return;
        } catch (err) {
          handleStoreError(res, err);
          return;
        }
      }
    }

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
        const outcome = await ctx.store.listDocuments(ctx.user.id, projectId);
        res.status(200).json(outcome);
        return;
      }

      if (req.method === 'POST') {
        const body = parseJsonBody(req, res);
        if (!body.ok) return;
        const parsed = UploadDocumentBodySchema.safeParse(body.data);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Invalid document upload payload.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }

        const env = deps.env ?? getServerEnv();
        const ocrProvider =
          deps.ocrProvider !== undefined
            ? deps.ocrProvider
            : await createServerOcrProviderFromEnv(env, deps.fetchImpl);

        const bytes = new Uint8Array(Buffer.from(parsed.data.contentBase64, 'base64'));
        const document = await ctx.store.uploadDocument(ctx.user, parsed.data.projectId, {
          documentId: parsed.data.documentId,
          fileName: parsed.data.fileName,
          mimeType: parsed.data.mimeType,
          bytes,
          ocrProvider,
          ocrDpi: env.OCR_DPI,
          ocrTimeoutMs: env.OCR_TIMEOUT_MS,
          ocrMaxPages: env.OCR_MAX_PAGES,
        });
        res.status(201).json({ document });
        return;
      }

      if (req.method === 'DELETE') {
        const id = getQueryParam(req, 'id');
        if (!id) {
          res.status(400).json({ error: 'id query param is required.', code: 'BAD_REQUEST' });
          return;
        }
        await ctx.store.deleteDocument(ctx.user, id);
        res.status(200).json({ deleted: true });
        return;
      }

      res.setHeader('Allow', 'GET, POST, DELETE, OPTIONS');
      res.status(405).json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' });
    } catch (err) {
      handleStoreError(res, err);
    }
  };
}

export default createDocumentsHandler();
