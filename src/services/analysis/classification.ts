import type { Requirement } from '../../lib/types';
import type { AIExtractedItem } from '../ai/extractionSchema';
import { extractExplicitDetails } from '../../../rules/extractors';
import { verifyQuote } from '../../../rules/quoteVerifier';
import { detectVagueTerms } from '../../../rules/vagueTerms';

const SPECULATIVE_LANGUAGE_RE =
  /\b(?:maybe|might|possibly|ideally|discussed|hoping|would be nice|eventually|later|tentative(?:ly)?|if possible|approximately|approx\.?|roughly)\b/i;

export interface ClassificationOutput {
  classified: Requirement[];
  verifiedCount: number;
  demotedFromExplicitCount: number;
  discardedCount: number;
}

/**
 * Verifies every AI candidate quote against originalText using Phase 2's deterministic
 * quoteVerifier, then assigns Confirmed or Unclear strictly via deterministic rules.
 */
export function classifyAICandidates(
  aiItems: readonly AIExtractedItem[],
  originalText: string,
): ClassificationOutput {
  const classified: Requirement[] = [];
  const quoteOccurrenceCursor = new Map<string, number>();
  let verifiedCount = 0;
  let demotedFromExplicitCount = 0;
  let discardedCount = 0;

  for (let i = 0; i < aiItems.length; i++) {
    const item = aiItems[i]!;
    const quoteKey = item.quote.trim().toLowerCase();
    const occurrenceIndex = quoteOccurrenceCursor.get(quoteKey) ?? 0;
    quoteOccurrenceCursor.set(quoteKey, occurrenceIndex + 1);

    const verification = verifyQuote(originalText, item.quote, { occurrenceIndex });
    if (
      !verification.valid ||
      !verification.matchedQuote ||
      verification.startIndex === null ||
      verification.endIndex === null
    ) {
      discardedCount++;
      continue;
    }

    verifiedCount++;
    const matchedQuote = verification.matchedQuote;
    const span = { start: verification.startIndex, end: verification.endIndex };

    const vagueInQuote = detectVagueTerms(matchedQuote);
    const entitiesInQuote = extractExplicitDetails(matchedQuote);
    const hasUncertainDate = entitiesInQuote.some(
      (ent) => ent.type === 'date' && ent.interpretationStatus === 'uncertain',
    );
    const isSpeculative = SPECULATIVE_LANGUAGE_RE.test(matchedQuote);

    const mustBeUnclear =
      item.candidateCategory === 'ambiguous' ||
      vagueInQuote.length > 0 ||
      hasUncertainDate ||
      isSpeculative;

    if (item.candidateCategory === 'explicit' && mustBeUnclear) {
      demotedFromExplicitCount++;
    }

    const classification = mustBeUnclear ? 'Unclear' : 'Confirmed';
    const category = item.category ?? vagueInQuote[0]?.category ?? 'other';

    classified.push({
      id: `ai-${i + 1}`,
      category,
      classification,
      label: item.label,
      sourceQuote: matchedQuote,
      explanation:
        mustBeUnclear && item.candidateCategory === 'explicit'
          ? `${item.reason} (Classified as Unclear by deterministic clarity rules.)`
          : item.reason,
      suggestedClarification:
        classification === 'Unclear'
          ? (item.suggestedClarification ??
            vagueInQuote[0]?.suggestedClarification ??
            `Clarify exact scope or commitment for "${matchedQuote}".`)
          : undefined,
      verificationStatus: 'verified',
      sourceSpan: span,
      sourceOccurrences: [{ quote: matchedQuote, start: span.start, end: span.end }],
      sourceDocumentId: 'initial-request',
      origin: 'AI',
      approvalStatus: 'Pending',
    });
  }

  return {
    classified,
    verifiedCount,
    demotedFromExplicitCount,
    discardedCount,
  };
}
