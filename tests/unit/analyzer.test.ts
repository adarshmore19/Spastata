import { describe, expect, it } from 'vitest';
import { AnalysisResultSchema } from '../../src/lib/schemas';
import type { MissingDecision, ProjectType, Requirement } from '../../src/lib/types';
import { analyzeRequest } from '../../rules/analyzer';
import { deduplicateMissingDecisions, deduplicateRequirements } from '../../rules/deduplicate';
import { generateClientQuestions } from '../../rules/questions';

describe('deduplicate', () => {
  it('merges duplicate vague terms while preserving all source occurrences', () => {
    const items: Requirement[] = [
      {
        id: 'v1',
        category: 'design',
        classification: 'Unclear',
        label: 'Ambiguous design term: "modern"',
        sourceQuote: 'modern',
        explanation: 'Subjective design term.',
        verificationStatus: 'verified',
        sourceOccurrences: [{ quote: 'modern', start: 10, end: 16 }],
      },
      {
        id: 'v2',
        category: 'design',
        classification: 'Unclear',
        label: 'Ambiguous design term: "modern"',
        sourceQuote: 'Modern',
        explanation: 'Subjective design term.',
        verificationStatus: 'verified',
        sourceOccurrences: [{ quote: 'Modern', start: 30, end: 36 }],
      },
    ];

    const deduped = deduplicateRequirements(items);
    expect(deduped).toHaveLength(1);
    expect(deduped[0]?.sourceOccurrences).toHaveLength(2);
  });

  it('merges duplicate checklist findings', () => {
    const items: MissingDecision[] = [
      {
        id: 'website-pages',
        category: 'deliverable',
        classification: 'Missing',
        label: 'Number of pages and sitemap',
        sourceQuote: null,
        explanation: 'Page count drives scope.',
        priority: 'high',
      },
      {
        id: 'website-pages',
        category: 'deliverable',
        classification: 'Missing',
        label: 'Number of pages and sitemap',
        sourceQuote: null,
        explanation: 'Page count drives scope.',
        priority: 'high',
      },
    ];

    expect(deduplicateMissingDecisions(items)).toHaveLength(1);
  });

  it('keeps related Confirmed and Unclear requirements separate when they address different aspects', () => {
    const items: Requirement[] = [
      {
        id: 'c1',
        category: 'deliverable',
        classification: 'Confirmed',
        label: 'Explicit pages count: 5 pages',
        sourceQuote: '5 pages',
        explanation: 'Exact count.',
        verificationStatus: 'verified',
      },
      {
        id: 'u1',
        category: 'deliverable',
        classification: 'Unclear',
        label: 'Ambiguous functionality term: "simple"',
        sourceQuote: 'simple',
        explanation: 'Scope ambiguity.',
        verificationStatus: 'verified',
      },
    ];

    const deduped = deduplicateRequirements(items);
    expect(deduped).toHaveLength(2);
  });

  it('does not merge contradictory details', () => {
    const items: Requirement[] = [
      {
        id: 'b1',
        category: 'constraint',
        classification: 'Confirmed',
        label: 'Budget/amount stated: $5,000',
        sourceQuote: '$5,000',
        explanation: 'Explicit budget.',
        verificationStatus: 'verified',
      },
      {
        id: 'b2',
        category: 'constraint',
        classification: 'Confirmed',
        label: 'Budget/amount stated: $10,000',
        sourceQuote: '$10,000',
        explanation: 'Explicit budget.',
        verificationStatus: 'verified',
      },
    ];

    expect(deduplicateRequirements(items)).toHaveLength(2);
  });
});

describe('client question generation', () => {
  it('orders by priority, removes duplicates, and targets 5-8 questions when many gaps exist', () => {
    const missing = Array.from({ length: 10 }, (_, idx) => ({
      decision: {
        id: `m-${idx}`,
        category: 'scope',
        classification: 'Missing' as const,
        label: `Missing decision ${idx}`,
        sourceQuote: null,
        explanation: `Matters ${idx}`,
        priority: idx < 4 ? ('high' as const) : idx < 8 ? ('medium' as const) : ('low' as const),
      },
      suggestedQuestion: `Question ${idx}?`,
    }));

    const questions = generateClientQuestions([], missing);
    expect(questions.length).toBeGreaterThanOrEqual(5);
    expect(questions.length).toBeLessThanOrEqual(8);
    expect(questions[0]?.priority).toBe('high');
  });
});

describe('analyzeRequest', () => {
  it('produces schema-valid deterministic output with reviewLevel rules_only', () => {
    const input =
      'Build a modern 5-page React website with ₹50,000 budget. Launch by 30 June. Our team will provide all website content.';
    const first = analyzeRequest(input, 'website');
    const second = analyzeRequest(input, 'website');

    expect(AnalysisResultSchema.safeParse(first).success).toBe(true);
    expect(first.reviewLevel).toBe('rules_only');
    expect(first.verification.allConfirmedVerified).toBe(true);
    expect(first.requirements).toEqual(second.requirements);
    expect(first.missingDecisions).toEqual(second.missingDecisions);
    expect(first.questions).toEqual(second.questions);
  });

  it('handles edge cases (empty, whitespace, long input, special chars, newlines, multilingual)', () => {
    const empty = analyzeRequest('', 'website');
    const whitespace = analyzeRequest('   \n\t  ', 'app');
    const longText = `Build a 5-page React website. ${'Additional details. '.repeat(600)}`;
    const longResult = analyzeRequest(longText, 'website');
    const special = analyzeRequest(
      'Build <script>alert(1)</script> app;\n-- Use Node.js & PostgreSQL!',
      'app',
    );
    const multilingual = analyzeRequest(
      'Website चाहिए with 5 pages and React frontend.',
      'website',
    );

    expect(AnalysisResultSchema.safeParse(empty).success).toBe(true);
    expect(empty.brief.summary).toBe('To be confirmed');
    expect(AnalysisResultSchema.safeParse(whitespace).success).toBe(true);
    expect(AnalysisResultSchema.safeParse(longResult).success).toBe(true);
    expect(AnalysisResultSchema.safeParse(special).success).toBe(true);
    expect(special.requirements.some((r) => r.sourceQuote === 'Node.js')).toBe(true);
    expect(AnalysisResultSchema.safeParse(multilingual).success).toBe(true);
    expect(multilingual.requirements.some((r) => r.sourceQuote === '5 pages')).toBe(true);
  });

  it('rejects malformed project types explicitly', () => {
    expect(() => analyzeRequest('Build a site', 'blockchain' as ProjectType)).toThrow(
      /Invalid project type/i,
    );
  });
});
