import { describe, expect, it } from 'vitest';
import { buildBriefFromAnalysis, TBC_PLACEHOLDER } from '@/lib/briefBuilder';
import { formatBriefAsMarkdown, formatBriefAsPlainText } from '@/lib/exportBrief';
import { buildHighlightedSegments, verifyQuoteInText } from '@/lib/quoteUtils';
import { AnalysisResultSchema } from '@/lib/schemas';
import type { Requirement } from '@/lib/types';
import { analyzeRequestMock, SAMPLE_SCENARIOS } from '@/services/mockAnalyzer';

describe('quoteUtils', () => {
  it('verifies verbatim and whitespace-normalized substrings honestly', () => {
    const text = 'Rebuild our 8-page marketing site\nby June 30, 2026.';
    expect(verifyQuoteInText(text, '8-page marketing site')).toBe(true);
    expect(verifyQuoteInText(text, 'marketing site by June 30, 2026')).toBe(true);
    expect(verifyQuoteInText(text, 'invented requirement')).toBe(false);
    expect(verifyQuoteInText(text, null)).toBe(false);
  });

  it('handles duplicate phrases without modifying the original source text', () => {
    const original = 'We want a modern homepage and a modern pricing page.';
    const requirements: Requirement[] = [
      {
        id: 'r1',
        category: 'clarity',
        classification: 'Unclear',
        label: 'First modern reference',
        sourceQuote: 'modern',
        explanation: 'Ambiguous style term.',
        verificationStatus: 'verified',
      },
      {
        id: 'r2',
        category: 'clarity',
        classification: 'Unclear',
        label: 'Second modern reference',
        sourceQuote: 'modern',
        explanation: 'Ambiguous style term.',
        verificationStatus: 'verified',
      },
    ];

    const segments = buildHighlightedSegments(original, requirements);
    const reconstructed = segments.map((seg) => seg.text).join('');
    const highlighted = segments.filter((seg) => seg.classification !== null);

    expect(reconstructed).toBe(original);
    expect(highlighted).toHaveLength(2);
    expect(highlighted[0]?.requirementIds).toEqual(['r1']);
    expect(highlighted[1]?.requirementIds).toEqual(['r2']);
  });
});

describe('mockAnalyzer', () => {
  it.each(SAMPLE_SCENARIOS)(
    'returns schema-valid results with real verbatim quotes for scenario "$title"',
    async (scenario) => {
      const result = await analyzeRequestMock(scenario.text, scenario.projectType);
      expect(AnalysisResultSchema.safeParse(result).success).toBe(true);

      for (const req of result.requirements) {
        if (req.sourceQuote) {
          expect(scenario.text.toLowerCase()).toContain(req.sourceQuote.toLowerCase());
          expect(req.verificationStatus).toBe('verified');
        }
      }

      for (const missing of result.missingDecisions) {
        expect(missing.sourceQuote).toBeNull();
      }
    },
  );

  it('never promotes Unclear items into Confirmed facts in the generated brief', () => {
    const unclearOnly: Requirement[] = [
      {
        id: 'u1',
        category: 'clarity',
        classification: 'Unclear',
        label: 'Modern design',
        sourceQuote: 'modern',
        explanation: 'Subjective adjective.',
        verificationStatus: 'verified',
      },
    ];

    const brief = buildBriefFromAnalysis('website', unclearOnly, []);
    expect(brief.confirmedItems).toHaveLength(0);
    expect(brief.summary).toBe(TBC_PLACEHOLDER);
    expect(brief.timeline).toBe(TBC_PLACEHOLDER);
    expect(brief.deliverables).toHaveLength(0);
  });
});

describe('exportBrief', () => {
  it('formats plain text and Markdown reflecting latest brief, deliverables, and questions', () => {
    const brief = buildBriefFromAnalysis(
      'website',
      [
        {
          id: 'c1',
          category: 'deliverable',
          classification: 'Confirmed',
          label: 'Pricing page',
          sourceQuote: 'pricing page',
          explanation: 'Named explicitly.',
          verificationStatus: 'verified',
        },
      ],
      [],
    );
    const deliverables = [
      { id: 'd1', title: 'Pricing page', completed: true, source: 'confirmed' as const },
    ];
    const questions = [
      {
        id: 'q1',
        question: 'Who provides final copy?',
        priority: 'high' as const,
        explanation: 'Needed before build.',
      },
    ];

    const plain = formatBriefAsPlainText(brief, deliverables, questions);
    const md = formatBriefAsMarkdown(brief, deliverables, questions);

    expect(plain).toContain('[x] Pricing page');
    expect(plain).toContain('[HIGH] Who provides final copy?');
    expect(md).toContain('# Project Brief (website)');
    expect(md).toContain('- [x] Pricing page');
    expect(md).toContain('- **[HIGH]** Who provides final copy?');
  });
});
