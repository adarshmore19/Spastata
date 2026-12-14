import type { EvaluationMode, EvaluationReport, MetricScore } from './types';

function fmtMetric(score: MetricScore): string {
  if (score.rate === null) {
    return `N/A (0/${score.denominator}; ${score.unlabelledCases} unlabelled)`;
  }
  return `${(score.rate * 100).toFixed(1)}% (${score.numerator}/${score.denominator})`;
}

/**
 * Generates a reproducible Markdown benchmark report across evaluated modes.
 */
export function formatEvaluationReportMarkdown(report: EvaluationReport): string {
  const lines: string[] = [
    `# Spastata Evaluation Report (${report.split})`,
    '',
    `- **Status:** ${report.status}`,
    `- **Evaluated At:** ${report.evaluatedAt}`,
    `- **Dataset Size:** ${report.datasetSize} cases`,
    `- **Composition:** website=${report.datasetComposition.website}, app=${report.datasetComposition.app}, design=${report.datasetComposition.design}, content=${report.datasetComposition.content}, other=${report.datasetComposition.other}`,
    `- **Model Config:** provider=${report.modelConfig.provider}, model=${report.modelConfig.model}, promptVersion=${report.modelConfig.promptVersion}`,
    '',
  ];

  if (report.status === 'pending') {
    lines.push('Evaluation is pending (no modes executed or dataset empty).', '');
  }

  const modeOrder: EvaluationMode[] = ['rules_only', 'ai_only', 'combined'];
  for (const mode of modeOrder) {
    const res = report.modes[mode];
    if (!res) continue;

    lines.push(
      `## Mode: ${mode}`,
      `- **Average Latency:** ${res.averageLatencyMs.toFixed(2)} ms/request`,
      `- **Confirmed Precision:** ${fmtMetric(res.metrics.confirmedPrecision)}`,
      `- **Confirmed Recall:** ${fmtMetric(res.metrics.confirmedRecall)}`,
      `- **Confirmed F1:** ${res.metrics.confirmedF1 !== null ? `${(res.metrics.confirmedF1 * 100).toFixed(1)}%` : 'N/A'}`,
      `- **Unclear Precision:** ${fmtMetric(res.metrics.unclearPrecision)}`,
      `- **Unclear Recall:** ${fmtMetric(res.metrics.unclearRecall)}`,
      `- **Missing Coverage:** ${fmtMetric(res.metrics.missingCoverage)}`,
      `- **Vague Precision:** ${fmtMetric(res.metrics.vaguePrecision)}`,
      `- **Vague Recall:** ${fmtMetric(res.metrics.vagueRecall)}`,
      `- **Contradiction Precision:** ${fmtMetric(res.metrics.contradictionPrecision)}`,
      `- **Contradiction Recall:** ${fmtMetric(res.metrics.contradictionRecall)}`,
      `- **Quote Verification Success:** ${fmtMetric(res.metrics.quoteVerificationSuccess)}`,
      `- **AI Proposal Verification Rate:** ${fmtMetric(res.metrics.aiProposalVerificationRate)}`,
      `- **Unsupported Brief Claims:** ${res.metrics.unsupportedBriefClaimCount}`,
      `- **Duplicate Finding Rate:** ${fmtMetric(res.metrics.duplicateFindingRate)}`,
      '',
    );

    const categoryRows = Object.values(res.byCategory);
    if (categoryRows.length > 0) {
      lines.push(
        '### Category-Level Breakdown',
        '',
        '| Project Type | Cases | Confirmed P | Confirmed R | Missing Cov. | Conflict R | Quote Verif. |',
        '| :--- | :---: | :---: | :---: | :---: | :---: | :---: |',
      );
      for (const row of categoryRows) {
        if (!row) continue;
        lines.push(
          `| ${row.projectType} | ${row.caseCount} | ${fmtMetric(row.metrics.confirmedPrecision)} | ${fmtMetric(row.metrics.confirmedRecall)} | ${fmtMetric(row.metrics.missingCoverage)} | ${fmtMetric(row.metrics.contradictionRecall)} | ${fmtMetric(row.metrics.quoteVerificationSuccess)} |`,
        );
      }
      lines.push('');
    }

    if (res.failureCases.length > 0) {
      lines.push('### Failure Cases');
      for (const fail of res.failureCases) {
        lines.push(
          `- \`${fail.caseId}\` [${fail.projectType}] (${fail.dimension} / ${fail.kind}): ${fail.detail}`,
        );
      }
      lines.push('');
    }
  }

  if (report.knownLimitations.length > 0) {
    lines.push('## Known Limitations');
    for (const item of report.knownLimitations) {
      lines.push(`- ${item}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
