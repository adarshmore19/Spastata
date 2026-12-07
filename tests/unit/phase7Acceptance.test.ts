import { describe, expect, it, vi } from 'vitest';
import { formatBriefAsMarkdown } from '@/lib/exportBrief';
import { deriveDeliverablesFromAnalysis } from '@/lib/briefBuilder';
import { AIProviderError, type AIProvider } from '@/services/ai/AIProvider';
import { AIService } from '@/services/ai/AIService';
import { runAnalysisPipeline } from '@/services/analysis/analysisPipeline';
import { analyzeRequest } from '../../rules/analyzer';

describe('Phase 7 Acceptance Scenarios (Implemented Scope)', () => {
  it('Scenario A: Basic website request extracts React, 5 pages Confirmed, modern Unclear, Missing, Questions, and exports Markdown', () => {
    const input = 'Build a modern website with 5 pages using React.';
    const result = analyzeRequest(input, 'website');

    expect(
      result.requirements.some(
        (r) => r.classification === 'Confirmed' && r.sourceQuote === 'React',
      ),
    ).toBe(true);
    expect(
      result.requirements.some(
        (r) => r.classification === 'Confirmed' && r.sourceQuote === '5 pages',
      ),
    ).toBe(true);
    expect(
      result.requirements.some((r) => r.classification === 'Unclear' && r.sourceQuote === 'modern'),
    ).toBe(true);
    expect(result.missingDecisions.length).toBeGreaterThan(0);
    expect(result.questions.length).toBeGreaterThan(0);

    const deliverables = deriveDeliverablesFromAnalysis(
      result.requirements,
      result.missingDecisions,
    );
    const md = formatBriefAsMarkdown(result.brief, deliverables, result.questions);
    expect(md).toContain('# Project Brief (website)');
    expect(md).toContain('React');
    expect(md).toContain('5 pages');
  });

  it('Scenario B: E-commerce request preserves deadline, flags fast, and does NOT invent a payment provider', () => {
    const input =
      'Build an e-commerce website with product management and payment integration. It should be fast and launch by 30 June 2027.';
    const result = analyzeRequest(input, 'website');

    expect(
      result.requirements.some((r) => r.classification === 'Unclear' && r.sourceQuote === 'fast'),
    ).toBe(true);
    expect(
      result.requirements.some(
        (r) => r.classification === 'Confirmed' && r.sourceQuote === '30 June 2027',
      ),
    ).toBe(true);
    expect(result.missingDecisions.some((m) => m.id === 'website-payments')).toBe(true);

    // Must never invent a payment provider like Stripe or PayPal
    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/Stripe|PayPal|Razorpay/i);
  });

  it('Scenario E: AI provider unavailable falls back safely to rules_only with clear warning and no crash', async () => {
    const unavailableProvider: AIProvider = {
      name: 'gemini',
      model: 'gemini-3.5-flash-lite',
      extractStructured: vi.fn().mockRejectedValue(
        new AIProviderError({
          message: 'Provider unavailable',
          code: 'NETWORK_ERROR',
          provider: 'gemini',
          retryable: false,
        }),
      ),
    };

    const result = await runAnalysisPipeline(
      'Build a modern website with 5 pages using React.',
      'website',
      {
        aiService: new AIService(unavailableProvider),
        providerName: 'gemini',
        modelName: 'gemini-3.5-flash-lite',
      },
    );

    expect(result.reviewLevel).toBe('rules_only');
    expect(result.observability?.fallbackUsed).toBe(true);
    expect(result.warnings.some((w) => /rules-only/i.test(w))).toBe(true);
    expect(result.verification.allConfirmedVerified).toBe(true);
  });
});
