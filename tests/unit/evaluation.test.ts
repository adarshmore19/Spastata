import { describe, expect, it, vi } from 'vitest';
import { DEVELOPMENT_DATASET } from '../../evaluation/datasets/development';
import { HELD_OUT_DATASET } from '../../evaluation/datasets/heldOut';
import { REGRESSION_DATASET } from '../../evaluation/datasets/regression';
import { assertDatasetsSeparated, computeEvaluationMetrics } from '../../evaluation/metrics';
import { formatEvaluationReportMarkdown } from '../../evaluation/report';
import { runEvaluationSuite } from '../../evaluation/runner';
import type { EvaluationCase } from '../../evaluation/types';
import { buildBriefFromAnalysis } from '@/lib/briefBuilder';
import type { AIProvider } from '@/services/ai/AIProvider';
import { AIService } from '@/services/ai/AIService';
import { analyzeRequest } from '../../rules/analyzer';

describe('Independent Evaluation Framework (P0-3)', () => {
  it('enforces strict separation between regression, development, and held-out datasets', () => {
    const check = assertDatasetsSeparated([
      REGRESSION_DATASET,
      DEVELOPMENT_DATASET,
      HELD_OUT_DATASET,
    ]);

    expect(check.valid).toBe(true);
    expect(check.conflicts).toHaveLength(0);
    expect(REGRESSION_DATASET).toHaveLength(30);
    expect(DEVELOPMENT_DATASET.length).toBeGreaterThanOrEqual(5);
    expect(HELD_OUT_DATASET.length).toBeGreaterThanOrEqual(8);
  });

  it('handles empty datasets cleanly with pending status and null metric rates', async () => {
    const report = await runEvaluationSuite([], { split: 'held_out' });

    expect(report.status).toBe('pending');
    expect(report.datasetSize).toBe(0);
    expect(Object.keys(report.modes)).toHaveLength(0);

    const md = formatEvaluationReportMarkdown(report);
    expect(md).toContain('Status:** pending');
    expect(md).toContain('Evaluation is pending');
  });

  it('excludes unannotated dimensions from numerator/denominator counts and computes exact P/R/F1', () => {
    const sampleAnnotated: EvaluationCase = {
      id: 'eval-p1',
      split: 'development',
      title: 'Partial matches',
      projectType: 'website',
      text: 'Build a clean website with 5 pages in React.',
      expectedConfirmed: ['5 pages', 'React', 'Next.js'], // Next.js absent -> 2 TP, 1 FN
      expectedUnclear: ['clean'],
      expectedMissing: ['website-content'],
    };

    const sampleUnlabelled: EvaluationCase = {
      id: 'eval-p2',
      split: 'development',
      title: 'Unlabelled confirmed/unclear',
      projectType: 'website',
      text: 'Need a modern site using Angular.',
      // intentionally leave expectedConfirmed / expectedUnclear undefined
      expectedMissing: ['website-content'],
    };

    const res1 = analyzeRequest(sampleAnnotated.text, 'website');
    const res2 = analyzeRequest(sampleUnlabelled.text, 'website');

    // Inject one fabricated unsupported brief claim in res1 clone to verify counter
    const poisonedBrief = buildBriefFromAnalysis(
      'website',
      [
        {
          id: 'REQ-999',
          category: 'constraint',
          classification: 'Confirmed',
          label: 'Fabricated provider',
          sourceQuote: 'Fabricated quote not in source',
          explanation: 'Test poison',
          verificationStatus: 'unverified',
        },
      ],
      [],
    );

    const { metrics } = computeEvaluationMetrics([
      { sample: sampleAnnotated, result: { ...res1, brief: poisonedBrief }, latencyMs: 2 },
      { sample: sampleUnlabelled, result: res2, latencyMs: 2 },
    ]);

    // Case 2 had expectedConfirmed === undefined so it must increment unlabelledCases and NOT pollute precision
    expect(metrics.confirmedPrecision.unlabelledCases).toBe(1);
    expect(metrics.confirmedPrecision.numerator).toBe(2);
    expect(metrics.confirmedPrecision.denominator).toBe(2);
    expect(metrics.confirmedRecall.numerator).toBe(2);
    expect(metrics.confirmedRecall.denominator).toBe(3);
    expect(metrics.confirmedF1).toBeCloseTo((2 * 1 * (2 / 3)) / (1 + 2 / 3), 5);
    expect(metrics.unsupportedBriefClaimCount).toBe(1);
  });

  it('benchmarks rules_only, ai_only, and combined modes separately and generates Markdown report', async () => {
    const subset = DEVELOPMENT_DATASET.slice(0, 2);

    const fakeProvider: AIProvider = {
      name: 'eval-mock-ai',
      model: 'mock-eval-v1',
      extractStructured: vi.fn(async ({ messages }) => {
        const userText = messages[1]?.content ?? '';
        const items = userText.includes('React')
          ? [
              {
                label: 'React technology',
                quote: 'React',
                candidateCategory: 'explicit',
                category: 'constraint',
                reason: 'Extracted framework.',
              },
            ]
          : [];
        return {
          provider: 'eval-mock-ai',
          model: 'mock-eval-v1',
          rawText: JSON.stringify({
            items,
            conflicts: [],
            context: { projectType: 'app', summary: 'Advisory' },
          }),
        };
      }),
    };

    const report = await runEvaluationSuite(subset, {
      split: 'development',
      modes: ['rules_only', 'ai_only', 'combined'],
      aiService: new AIService(fakeProvider),
      providerName: 'eval-mock-ai',
      modelName: 'mock-eval-v1',
    });

    expect(report.status).toBe('completed');
    expect(report.modes.rules_only).toBeDefined();
    expect(report.modes.ai_only).toBeDefined();
    expect(report.modes.combined).toBeDefined();
    expect(report.modes.rules_only?.metrics.unsupportedBriefClaimCount).toBe(0);

    const md = formatEvaluationReportMarkdown(report);
    expect(md).toContain('# Spastata Evaluation Report (development)');
    expect(md).toContain('## Mode: rules_only');
    expect(md).toContain('## Mode: ai_only');
    expect(md).toContain('## Mode: combined');
  });

  it('evaluates development and held-out datasets deterministically in rules_only mode without fabricated results', async () => {
    const devReport = await runEvaluationSuite(DEVELOPMENT_DATASET, {
      split: 'development',
      modes: ['rules_only'],
    });
    const heldOutReport = await runEvaluationSuite(HELD_OUT_DATASET, {
      split: 'held_out',
      modes: ['rules_only'],
    });

    expect(devReport.status).toBe('completed');
    expect(heldOutReport.status).toBe('completed');
    expect(heldOutReport.modes.rules_only?.metrics.unsupportedBriefClaimCount).toBe(0);
    expect(heldOutReport.modes.rules_only?.metrics.quoteVerificationSuccess.rate).toBe(1);
    expect(heldOutReport.modes.rules_only?.metrics.duplicateFindingRate.numerator).toBe(0);

    console.info('\n' + formatEvaluationReportMarkdown(heldOutReport));
  });
});
