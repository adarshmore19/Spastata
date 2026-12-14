import { verifyQuote } from '../rules/quoteVerifier';
import type { Requirement } from '../src/lib/types';
import type {
  EvaluatedCaseOutput,
  EvaluationCase,
  EvaluationMetrics,
  FailureCaseRecord,
  MetricScore,
} from './types';

function makeScore(
  numerator: number,
  denominator: number,
  unlabelledCases: number,
  definition: string,
): MetricScore {
  return {
    numerator,
    denominator,
    rate: denominator > 0 ? numerator / denominator : null,
    unlabelledCases,
    definition,
  };
}

function normalizeQuote(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function quoteMatches(predictedQuote: string | null, expectedQuote: string): boolean {
  if (!predictedQuote) return false;
  const pred = normalizeQuote(predictedQuote);
  const exp = normalizeQuote(expectedQuote);
  return pred === exp || pred.includes(exp) || exp.includes(pred);
}

function matchBipartite(
  predicted: readonly string[],
  expected: readonly string[],
): { matchedExpected: Set<number>; matchedPredicted: Set<number> } {
  const matchedExpected = new Set<number>();
  const matchedPredicted = new Set<number>();

  expected.forEach((expItem, expIdx) => {
    const matchIdx = predicted.findIndex(
      (predItem, predIdx) => !matchedPredicted.has(predIdx) && quoteMatches(predItem, expItem),
    );
    if (matchIdx !== -1) {
      matchedExpected.add(expIdx);
      matchedPredicted.add(matchIdx);
    }
  });

  return { matchedExpected, matchedPredicted };
}

function isVagueRequirement(req: Requirement): boolean {
  return req.classification === 'Unclear' && /^ambiguous\s+/i.test(req.label);
}

/**
 * Computes reproducible, honest IR/verification metrics with explicit denominators
 * and strict exclusion of unannotated dimensions from numerator/denominator sums.
 */
export function computeEvaluationMetrics(outputs: readonly EvaluatedCaseOutput[]): {
  metrics: EvaluationMetrics;
  failureCases: FailureCaseRecord[];
} {
  const failureCases: FailureCaseRecord[] = [];

  let confTP = 0;
  let confPredTotal = 0;
  let confExpTotal = 0;
  let confUnlabelled = 0;

  let unclearTP = 0;
  let unclearPredTotal = 0;
  let unclearExpTotal = 0;
  let unclearUnlabelled = 0;

  let missingCovered = 0;
  let missingExpTotal = 0;
  let missingUnlabelled = 0;

  let vagueTP = 0;
  let vaguePredTotal = 0;
  let vagueExpTotal = 0;
  let vagueUnlabelled = 0;

  let conflictTP = 0;
  let conflictPredTotal = 0;
  let conflictExpTotal = 0;
  let conflictUnlabelled = 0;

  let quotesVerified = 0;
  let quotesTotal = 0;
  let aiProposalsVerified = 0;
  let aiProposalsTotal = 0;
  let unsupportedBriefClaimCount = 0;
  let duplicateCount = 0;
  let totalFindings = 0;

  for (const { sample, result } of outputs) {
    const confirmed = result.requirements.filter((r) => r.classification === 'Confirmed');
    const unclear = result.requirements.filter((r) => r.classification === 'Unclear');
    const vague = result.requirements.filter(isVagueRequirement);
    const conflicts = result.conflicts ?? [];

    // 1. Confirmed Precision & Recall (when expectedConfirmed is annotated)
    if (sample.expectedConfirmed !== undefined) {
      const predQuotes = confirmed.map((r) => r.sourceQuote ?? '');
      const { matchedExpected, matchedPredicted } = matchBipartite(
        predQuotes,
        sample.expectedConfirmed,
      );

      confTP += matchedExpected.size;
      confPredTotal += predQuotes.length;
      confExpTotal += sample.expectedConfirmed.length;

      sample.expectedConfirmed.forEach((exp, idx) => {
        if (!matchedExpected.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'confirmed',
            kind: 'false_negative',
            detail: `Missed expected Confirmed quote "${exp}"`,
          });
        }
      });

      predQuotes.forEach((pred, idx) => {
        if (!matchedPredicted.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'confirmed',
            kind: 'false_positive',
            detail: `Unannotated Confirmed quote returned "${pred}"`,
          });
        }
      });
    } else {
      confUnlabelled++;
    }

    // 2. Unclear Precision & Recall (when expectedUnclear is annotated)
    if (sample.expectedUnclear !== undefined) {
      const predQuotes = unclear.map((r) => r.sourceQuote ?? '');
      const { matchedExpected, matchedPredicted } = matchBipartite(
        predQuotes,
        sample.expectedUnclear,
      );

      unclearTP += matchedExpected.size;
      unclearPredTotal += predQuotes.length;
      unclearExpTotal += sample.expectedUnclear.length;

      sample.expectedUnclear.forEach((exp, idx) => {
        if (!matchedExpected.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'unclear',
            kind: 'false_negative',
            detail: `Missed expected Unclear quote "${exp}"`,
          });
        }
      });
      predQuotes.forEach((pred, idx) => {
        if (!matchedPredicted.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'unclear',
            kind: 'false_positive',
            detail: `Unexpected Unclear item "${pred}"`,
          });
        }
      });
    } else {
      unclearUnlabelled++;
    }

    // 3. Missing-decision coverage
    if (sample.expectedMissing !== undefined) {
      const predictedIds = new Set(result.missingDecisions.map((m) => m.id));
      for (const expId of sample.expectedMissing) {
        missingExpTotal++;
        if (predictedIds.has(expId)) {
          missingCovered++;
        } else {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'missing',
            kind: 'false_negative',
            detail: `Missed expected Missing decision "${expId}"`,
          });
        }
      }
    } else {
      missingUnlabelled++;
    }

    // 4. Vague-term Precision & Recall
    if (sample.expectedVagueTerms !== undefined) {
      const predQuotes = vague.map((r) => r.sourceQuote ?? '');
      const { matchedExpected, matchedPredicted } = matchBipartite(
        predQuotes,
        sample.expectedVagueTerms,
      );
      vagueTP += matchedExpected.size;
      vaguePredTotal += predQuotes.length;
      vagueExpTotal += sample.expectedVagueTerms.length;

      sample.expectedVagueTerms.forEach((exp, idx) => {
        if (!matchedExpected.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'vague',
            kind: 'false_negative',
            detail: `Missed planted vague term "${exp}"`,
          });
        }
      });
      predQuotes.forEach((pred, idx) => {
        if (!matchedPredicted.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'vague',
            kind: 'false_positive',
            detail: `Unexpected vague-term flag "${pred}"`,
          });
        }
      });
    } else {
      vagueUnlabelled++;
    }

    // 5. Contradiction Precision & Recall
    if (sample.expectedContradictions !== undefined) {
      const matchedExpConflicts = new Set<number>();
      const matchedPredConflicts = new Set<number>();

      sample.expectedContradictions.forEach((exp, expIdx) => {
        const matchIdx = conflicts.findIndex(
          (pred, predIdx) =>
            !matchedPredConflicts.has(predIdx) &&
            pred.category === exp.category &&
            ((quoteMatches(pred.firstQuote, exp.firstQuote) &&
              quoteMatches(pred.secondQuote, exp.secondQuote)) ||
              (quoteMatches(pred.firstQuote, exp.secondQuote) &&
                quoteMatches(pred.secondQuote, exp.firstQuote))),
        );
        if (matchIdx !== -1) {
          matchedExpConflicts.add(expIdx);
          matchedPredConflicts.add(matchIdx);
        }
      });

      conflictTP += matchedExpConflicts.size;
      conflictPredTotal += conflicts.length;
      conflictExpTotal += sample.expectedContradictions.length;

      sample.expectedContradictions.forEach((exp, idx) => {
        if (!matchedExpConflicts.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'contradiction',
            kind: 'false_negative',
            detail: `Missed expected ${exp.category} conflict ("${exp.firstQuote}" vs "${exp.secondQuote}")`,
          });
        }
      });
      conflicts.forEach((pred, idx) => {
        if (!matchedPredConflicts.has(idx)) {
          failureCases.push({
            caseId: sample.id,
            title: sample.title,
            projectType: sample.projectType,
            dimension: 'contradiction',
            kind: 'false_positive',
            detail: `False-positive ${pred.category} conflict ("${pred.firstQuote}" vs "${pred.secondQuote}")`,
          });
        }
      });
    } else {
      conflictUnlabelled++;
    }

    // 6. Quote Verification Success across requirements and conflicts
    for (const req of [...confirmed, ...unclear]) {
      quotesTotal++;
      if (req.sourceQuote && verifyQuote(sample.text, req.sourceQuote).valid) {
        quotesVerified++;
      }
    }
    for (const conf of conflicts) {
      quotesTotal += 2;
      if (verifyQuote(sample.text, conf.firstQuote).valid) quotesVerified++;
      if (verifyQuote(sample.text, conf.secondQuote).valid) quotesVerified++;
    }

    // 6b. AI proposal verification rate across AI-proposed items (excluding discarded or unverified)
    const aiReqs = result.requirements.filter((r) => r.origin === 'AI');
    const aiDiscarded =
      result.observability?.aiAttempted && result.observability?.aiSucceeded
        ? (result.trustSummary?.aiProposalsRejectedCount ?? 0)
        : 0;
    aiProposalsTotal += aiReqs.length + aiDiscarded;
    aiProposalsVerified += aiReqs.filter(
      (r) => r.verificationStatus === 'verified' && Boolean(r.sourceQuote),
    ).length;

    // 7. Unsupported brief claims
    for (const briefItem of result.brief.confirmedItems) {
      if (
        briefItem.classification !== 'Confirmed' ||
        !verifyQuote(sample.text, briefItem.sourceQuote).valid
      ) {
        unsupportedBriefClaimCount++;
      }
    }

    // 8. Duplicate findings
    totalFindings += result.requirements.length + result.missingDecisions.length + conflicts.length;
    const reqKeys = new Set(
      result.requirements.map(
        (r) => `${r.classification}::${r.category.toLowerCase()}::${r.label.toLowerCase()}`,
      ),
    );
    duplicateCount += result.requirements.length - reqKeys.size;
    duplicateCount +=
      result.missingDecisions.length - new Set(result.missingDecisions.map((m) => m.id)).size;
  }

  const confirmedPrecision = makeScore(
    confTP,
    confPredTotal,
    confUnlabelled,
    'Matched Confirmed quotes / total predicted Confirmed requirements across annotated cases',
  );
  const confirmedRecall = makeScore(
    confTP,
    confExpTotal,
    confUnlabelled,
    'Matched Confirmed quotes / total expected Confirmed annotations across annotated cases',
  );
  const confirmedF1 =
    confirmedPrecision.rate !== null &&
    confirmedRecall.rate !== null &&
    confirmedPrecision.rate + confirmedRecall.rate > 0
      ? (2 * confirmedPrecision.rate * confirmedRecall.rate) /
        (confirmedPrecision.rate + confirmedRecall.rate)
      : null;

  return {
    metrics: {
      confirmedPrecision,
      confirmedRecall,
      confirmedF1,
      unclearPrecision: makeScore(
        unclearTP,
        unclearPredTotal,
        unclearUnlabelled,
        'Matched Unclear quotes / total predicted Unclear items across annotated cases',
      ),
      unclearRecall: makeScore(
        unclearTP,
        unclearExpTotal,
        unclearUnlabelled,
        'Matched Unclear quotes / total expected Unclear annotations across annotated cases',
      ),
      missingCoverage: makeScore(
        missingCovered,
        missingExpTotal,
        missingUnlabelled,
        'Expected Missing checklist IDs surfaced / total expected Missing annotations',
      ),
      vaguePrecision: makeScore(
        vagueTP,
        vaguePredTotal,
        vagueUnlabelled,
        'Matched vague-term flags / total vague-term flags emitted across annotated cases',
      ),
      vagueRecall: makeScore(
        vagueTP,
        vagueExpTotal,
        vagueUnlabelled,
        'Matched vague-term flags / total planted vague-term annotations',
      ),
      contradictionPrecision: makeScore(
        conflictTP,
        conflictPredTotal,
        conflictUnlabelled,
        'Matched conflicts / total predicted conflicts across annotated cases',
      ),
      contradictionRecall: makeScore(
        conflictTP,
        conflictExpTotal,
        conflictUnlabelled,
        'Matched conflicts / total expected conflict annotations',
      ),
      quoteVerificationSuccess: makeScore(
        quotesVerified,
        quotesTotal,
        0,
        'Verifiable quotes (Confirmed, Unclear, and Conflict quotes) / total emitted quotes',
      ),
      aiProposalVerificationRate: makeScore(
        aiProposalsVerified,
        aiProposalsTotal,
        0,
        'Quote-verified AI-origin requirements / total AI proposals retained or rejected',
      ),
      unsupportedBriefClaimCount,
      duplicateFindingRate: makeScore(
        duplicateCount,
        totalFindings,
        0,
        'Duplicate finding count / total findings (requirements + missing decisions + conflicts)',
      ),
    },
    failureCases,
  };
}

/**
 * Verifies that regression, development, and held-out dataset splits contain zero
 * overlapping IDs or identical normalized request texts.
 */
export function assertDatasetsSeparated(splits: readonly (readonly EvaluationCase[])[]): {
  valid: boolean;
  conflicts: string[];
} {
  const seenIds = new Map<string, string>();
  const seenTexts = new Map<string, string>();
  const conflicts: string[] = [];

  for (const dataset of splits) {
    for (const item of dataset) {
      const prevIdSplit = seenIds.get(item.id);
      if (prevIdSplit) {
        conflicts.push(`Duplicate ID "${item.id}" across ${prevIdSplit} and ${item.split}`);
      } else {
        seenIds.set(item.id, item.split);
      }

      const normText = normalizeQuote(item.text);
      const prevTextSplit = seenTexts.get(normText);
      if (prevTextSplit) {
        conflicts.push(
          `Duplicate text for "${item.id}" (${item.split}) already present in ${prevTextSplit}`,
        );
      } else {
        seenTexts.set(normText, item.split);
      }
    }
  }

  return { valid: conflicts.length === 0, conflicts };
}
