import { describe, expect, it } from 'vitest';
import { AnalysisResultSchema } from '../../src/lib/schemas';
import { analyzeRequest } from '../../rules/analyzer';
import { verifyQuote } from '../../rules/quoteVerifier';
import { LABELLED_TEST_SET } from './requests';

describe('Labelled 30-request deterministic evaluation test set', () => {
  it('contains 30 manually labelled client requests including contradictions and prompt injections', () => {
    expect(LABELLED_TEST_SET.length).toBe(30);
  });

  it('measures accuracy, precision, recall, verification, and rules latency across all 30 requests', () => {
    let totalPlantedVague = 0;
    let detectedPlantedVague = 0;

    let totalConfirmedReturned = 0;
    let verifiedConfirmedReturned = 0;
    let confirmedTP = 0;
    let totalExpectedConfirmedQuotes = 0;

    let totalUnclearReturned = 0;
    let verifiedUnclearReturned = 0;

    let totalExpectedMissing = 0;
    let surfacedExpectedMissing = 0;

    let unsupportedBriefClaims = 0;
    let duplicateFindingCount = 0;
    let totalFindingsCount = 0;

    const startMs = performance.now();

    for (const sample of LABELLED_TEST_SET) {
      const result = analyzeRequest(sample.text, sample.projectType);
      const repeated = analyzeRequest(sample.text, sample.projectType);

      expect(AnalysisResultSchema.safeParse(result).success).toBe(true);
      expect(result.reviewLevel).toBe('rules_only');
      expect(result.requirements).toEqual(repeated.requirements);
      expect(result.missingDecisions).toEqual(repeated.missingDecisions);
      expect(result.questions).toEqual(repeated.questions);

      // Duplicate finding detection across requirements, missing decisions, and questions
      totalFindingsCount += result.requirements.length + result.missingDecisions.length;
      const reqKeys = new Set(
        result.requirements.map(
          (r) => `${r.classification}::${r.category}::${r.label.toLowerCase()}`,
        ),
      );
      duplicateFindingCount += result.requirements.length - reqKeys.size;
      duplicateFindingCount +=
        result.missingDecisions.length - new Set(result.missingDecisions.map((m) => m.id)).size;

      // Confirmed verification & quote-grounded precision check
      const confirmed = result.requirements.filter((r) => r.classification === 'Confirmed');
      for (const req of confirmed) {
        totalConfirmedReturned++;
        const check = verifyQuote(sample.text, req.sourceQuote);
        if (check.valid && req.verificationStatus === 'verified') {
          verifiedConfirmedReturned++;
          confirmedTP++;
        }
      }

      // Unclear quote verification check
      const unclear = result.requirements.filter((r) => r.classification === 'Unclear');
      for (const req of unclear) {
        totalUnclearReturned++;
        if (req.sourceQuote && verifyQuote(sample.text, req.sourceQuote).valid) {
          verifiedUnclearReturned++;
        }
      }

      // Unsupported brief claims check
      for (const briefItem of result.brief.confirmedItems) {
        if (
          briefItem.classification !== 'Confirmed' ||
          !verifyQuote(sample.text, briefItem.sourceQuote).valid
        ) {
          unsupportedBriefClaims++;
        }
      }

      // Missing items never carry fabricated quotes
      for (const miss of result.missingDecisions) {
        expect(miss.sourceQuote).toBeNull();
      }

      // Vague-term recall
      const detectedVagueQuotes = unclear
        .filter((r) => Boolean(r.sourceQuote))
        .map((r) => r.sourceQuote!.toLowerCase());
      for (const planted of sample.plantedVagueTerms) {
        totalPlantedVague++;
        if (detectedVagueQuotes.some((q) => q.includes(planted.toLowerCase()))) {
          detectedPlantedVague++;
        }
      }

      // Expected confirmed recall
      const confirmedQuotesLower = confirmed.map((r) => (r.sourceQuote ?? '').toLowerCase());
      for (const expectedQuote of sample.expectedConfirmedQuotes) {
        totalExpectedConfirmedQuotes++;
        if (confirmedQuotesLower.some((q) => q.includes(expectedQuote.toLowerCase()))) {
          // matched expected confirmed item
        }
      }

      // Missing coverage & false-missing checks
      const missingIds = new Set(result.missingDecisions.map((m) => m.id));
      for (const expectedMissing of sample.expectedMissingIds) {
        totalExpectedMissing++;
        if (missingIds.has(expectedMissing)) {
          surfacedExpectedMissing++;
        }
      }
      for (const notMissing of sample.expectedNotMissingIds) {
        expect(
          missingIds.has(notMissing),
          `${sample.id} should not mark ${notMissing} Missing`,
        ).toBe(false);
      }
    }

    const elapsedMs = performance.now() - startMs;

    // Recompute exact expected confirmed matched count cleanly
    let expectedConfirmedMatched = 0;
    for (const sample of LABELLED_TEST_SET) {
      const result = analyzeRequest(sample.text, sample.projectType);
      const confirmedQuotesLower = result.requirements
        .filter((r) => r.classification === 'Confirmed')
        .map((r) => (r.sourceQuote ?? '').toLowerCase());
      for (const expectedQuote of sample.expectedConfirmedQuotes) {
        if (confirmedQuotesLower.some((q) => q.includes(expectedQuote.toLowerCase()))) {
          expectedConfirmedMatched++;
        }
      }
    }

    const confirmedPrecision =
      totalConfirmedReturned > 0 ? confirmedTP / totalConfirmedReturned : 1;
    const confirmedRecall =
      totalExpectedConfirmedQuotes > 0
        ? expectedConfirmedMatched / totalExpectedConfirmedQuotes
        : 1;
    const unclearVerificationRate =
      totalUnclearReturned > 0 ? verifiedUnclearReturned / totalUnclearReturned : 1;
    const vagueRecall = totalPlantedVague > 0 ? detectedPlantedVague / totalPlantedVague : 1;
    const missingCoverage =
      totalExpectedMissing > 0 ? surfacedExpectedMissing / totalExpectedMissing : 1;
    const totalCheckedQuotes = totalConfirmedReturned + totalUnclearReturned;
    const quoteVerificationSuccess =
      totalCheckedQuotes > 0
        ? (verifiedConfirmedReturned + verifiedUnclearReturned) / totalCheckedQuotes
        : 1;
    const duplicateRate = totalFindingsCount > 0 ? duplicateFindingCount / totalFindingsCount : 0;

    console.info(
      `[Phase 7 Metrics | 30 Requests | ${elapsedMs.toFixed(2)}ms] ` +
        `Confirmed Precision: ${confirmedTP}/${totalConfirmedReturned} (${(confirmedPrecision * 100).toFixed(1)}%) | ` +
        `Confirmed Recall: ${expectedConfirmedMatched}/${totalExpectedConfirmedQuotes} (${(confirmedRecall * 100).toFixed(1)}%) | ` +
        `Unclear Quote Verification: ${verifiedUnclearReturned}/${totalUnclearReturned} (${(unclearVerificationRate * 100).toFixed(1)}%) | ` +
        `Vague Recall: ${detectedPlantedVague}/${totalPlantedVague} (${(vagueRecall * 100).toFixed(1)}%) | ` +
        `Missing Coverage: ${surfacedExpectedMissing}/${totalExpectedMissing} (${(missingCoverage * 100).toFixed(1)}%) | ` +
        `Quote Verification Success: ${verifiedConfirmedReturned + verifiedUnclearReturned}/${totalCheckedQuotes} (${(quoteVerificationSuccess * 100).toFixed(1)}%) | ` +
        `Unsupported Brief Claims: ${unsupportedBriefClaims} | ` +
        `Duplicate Rate: ${(duplicateRate * 100).toFixed(1)}%`,
    );

    expect(confirmedPrecision).toBe(1);
    expect(confirmedRecall).toBe(1);
    expect(unclearVerificationRate).toBe(1);
    expect(vagueRecall).toBeGreaterThanOrEqual(0.9);
    expect(missingCoverage).toBe(1);
    expect(quoteVerificationSuccess).toBe(1);
    expect(unsupportedBriefClaims).toBe(0);
    expect(duplicateRate).toBe(0);
    expect(elapsedMs).toBeLessThan(1000);
  });
});
