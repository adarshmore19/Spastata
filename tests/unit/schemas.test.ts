import { describe, expect, it } from 'vitest';
import {
  AnalysisResultSchema,
  AnalyzeRequestSchema,
  MissingDecisionSchema,
  RequirementSchema,
} from '@/lib/schemas';
import { analyzeWithRules } from '@rules/analyzer';

describe('Shared schemas', () => {
  it('accepts a Confirmed requirement with a verbatim sourceQuote', () => {
    const parsed = RequirementSchema.safeParse({
      id: 'req-1',
      category: 'deliverable',
      classification: 'Confirmed',
      label: '5-page marketing website',
      sourceQuote: '5 pages',
      explanation: 'Explicitly specifies page count.',
      verificationStatus: 'verified',
    });

    expect(parsed.success).toBe(true);
  });

  it('rejects a Confirmed requirement without a sourceQuote', () => {
    const parsed = RequirementSchema.safeParse({
      id: 'req-2',
      category: 'deliverable',
      classification: 'Confirmed',
      label: '5-page marketing website',
      sourceQuote: null,
      explanation: 'Missing verbatim source.',
      verificationStatus: 'unverified',
    });

    expect(parsed.success).toBe(false);
  });

  it('rejects Missing items that contain a fabricated sourceQuote', () => {
    const reqParsed = RequirementSchema.safeParse({
      id: 'req-3',
      category: 'content',
      classification: 'Missing',
      label: 'Content owner',
      sourceQuote: 'client will write copy',
      explanation: 'Not stated in original request.',
      verificationStatus: 'unverified',
    });

    const missingParsed = MissingDecisionSchema.safeParse({
      id: 'miss-1',
      category: 'content',
      classification: 'Missing',
      label: 'Content owner',
      sourceQuote: 'fabricated quote',
      explanation: 'Not stated in original request.',
      priority: 'high',
    });

    expect(reqParsed.success).toBe(false);
    expect(missingParsed.success).toBe(false);
  });

  it('validates AnalyzeRequestSchema bounds', () => {
    expect(AnalyzeRequestSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(
      AnalyzeRequestSchema.safeParse({ text: 'Build a 5-page site', projectType: 'website' })
        .success,
    ).toBe(true);
  });

  it('validates rules stub output against AnalysisResultSchema', () => {
    const stubResult = analyzeWithRules('Build a modern website', 'website');
    const parsed = AnalysisResultSchema.safeParse(stubResult);
    expect(parsed.success).toBe(true);
  });
});
