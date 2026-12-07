import type { VercelRequest, VercelResponse } from '@vercel/node';
import { describe, expect, it, vi } from 'vitest';
import { AnalysisResultSchema } from '@/lib/schemas';
import {
  apiAnalysisService,
  mockAnalysisService,
  rulesAnalysisService,
} from '@/services/analysisService';
import { getServerEnv } from '../../api/_env';
import { createAnalyzeHandler } from '../../api/analyze';

describe('AnalysisService interface', () => {
  it('supports swapping mock and deterministic rules services cleanly', async () => {
    const request = {
      text: 'Build a modern 5-page React website by 30 June with ₹50,000 budget.',
      projectType: 'website' as const,
    };

    const rulesResult = await rulesAnalysisService.analyze(request);
    const mockResult = await mockAnalysisService.analyze(request);

    expect(AnalysisResultSchema.safeParse(rulesResult).success).toBe(true);
    expect(AnalysisResultSchema.safeParse(mockResult).success).toBe(true);
    expect(rulesResult.reviewLevel).toBe('rules_only');
    expect(rulesResult.extractedEntities.length).toBeGreaterThan(0);
    expect(rulesResult.verification.allConfirmedVerified).toBe(true);
  });

  it('parses POST /api/analyze responses cleanly via apiAnalysisService', async () => {
    let capturedBody: unknown;
    const handler = createAnalyzeHandler({
      env: getServerEnv({ AI_API_KEY: '' }),
      rateLimitFn: async () => ({
        allowed: true,
        remaining: 19,
        limit: 20,
        scope: 'instance-fallback',
      }),
    });

    const mockRes = {
      setHeader: () => mockRes,
      status: () => mockRes,
      json: (body: unknown) => {
        capturedBody = body;
        return mockRes;
      },
    } as unknown as VercelResponse;

    await handler(
      {
        method: 'POST',
        headers: {},
        body: { text: 'Build a 5-page website.', projectType: 'website' },
      } as VercelRequest,
      mockRes,
    );

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(capturedBody), { status: 200 }));

    try {
      const parsed = await apiAnalysisService.analyze({
        text: 'Build a 5-page website.',
        projectType: 'website',
      });
      expect(parsed.reviewLevel).toBe('rules_only');
      expect(parsed.requirements.some((r) => r.sourceQuote === '5-page')).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
