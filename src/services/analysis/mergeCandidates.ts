import type { Requirement } from '../../lib/types';
import { deduplicateRequirements } from '../../../rules/deduplicate';

function spansOverlap(
  a: { start: number; end: number } | undefined,
  b: { start: number; end: number } | undefined,
): boolean {
  if (!a || !b) return false;
  return a.start < b.end && a.end > b.start;
}

/**
 * Merges deterministic Phase 2 requirements with deterministically-classified AI findings.
 * Deterministic rules retain authority: AI Confirmed items cannot override deterministic Unclear items
 * on overlapping spans, and identical findings are deduplicated without dropping distinct aspects.
 */
export function mergeRequirements(
  deterministicItems: readonly Requirement[],
  aiItems: readonly Requirement[],
): Requirement[] {
  const merged: Requirement[] = [...deterministicItems];

  for (const aiItem of aiItems) {
    const aiQuoteLower = (aiItem.sourceQuote ?? '').trim().toLowerCase();

    const conflictsWithDeterministicUnclear = deterministicItems.some(
      (det) =>
        det.classification === 'Unclear' &&
        aiItem.classification === 'Confirmed' &&
        (spansOverlap(det.sourceSpan, aiItem.sourceSpan) ||
          (aiQuoteLower.length > 0 &&
            (det.sourceQuote ?? '').trim().toLowerCase() === aiQuoteLower)),
    );

    if (conflictsWithDeterministicUnclear) {
      // Preserve deterministic Unclear authority rather than promoting to Confirmed.
      continue;
    }

    const alreadyCovered = deterministicItems.some((det) => {
      const sameQuote =
        aiQuoteLower.length > 0 && (det.sourceQuote ?? '').trim().toLowerCase() === aiQuoteLower;
      const sameClass = det.classification === aiItem.classification;
      return sameQuote && sameClass;
    });

    if (alreadyCovered) {
      continue;
    }

    merged.push(aiItem);
  }

  return deduplicateRequirements(merged);
}
