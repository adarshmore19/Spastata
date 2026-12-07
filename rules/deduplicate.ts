import type {
  MissingDecision,
  QuestionPriority,
  Requirement,
  SourceOccurrence,
} from '../src/lib/types';

const PRIORITY_RANK: Record<QuestionPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function normalizeKeyPart(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function mergeOccurrences(
  existing: readonly SourceOccurrence[] | undefined,
  incoming: readonly SourceOccurrence[] | undefined,
  fallbackQuote: string | null,
  fallbackSpan?: { start: number; end: number },
): SourceOccurrence[] | undefined {
  const combined: SourceOccurrence[] = [...(existing ?? [])];
  if (combined.length === 0 && fallbackQuote && fallbackSpan) {
    combined.push({ quote: fallbackQuote, start: fallbackSpan.start, end: fallbackSpan.end });
  }

  for (const item of incoming ?? []) {
    if (!combined.some((occ) => occ.start === item.start && occ.end === item.end)) {
      combined.push(item);
    }
  }

  return combined.length > 0 ? combined.sort((a, b) => a.start - b.start) : undefined;
}

/**
 * Merges duplicate requirement findings while preserving distinct classifications,
 * non-identical values (e.g. contradictory budgets/dates), and all source occurrences.
 */
export function deduplicateRequirements(requirements: readonly Requirement[]): Requirement[] {
  const mergedMap = new Map<string, Requirement>();

  for (const req of requirements) {
    const key = `${req.classification}::${normalizeKeyPart(req.category)}::${normalizeKeyPart(req.label)}`;
    const existing = mergedMap.get(key);

    if (!existing) {
      mergedMap.set(key, {
        ...req,
        sourceOccurrences: mergeOccurrences(
          req.sourceOccurrences,
          undefined,
          req.sourceQuote,
          req.sourceSpan,
        ),
      });
      continue;
    }

    const combinedOccurrences = mergeOccurrences(
      existing.sourceOccurrences,
      req.sourceOccurrences ??
        (req.sourceQuote && req.sourceSpan
          ? [{ quote: req.sourceQuote, start: req.sourceSpan.start, end: req.sourceSpan.end }]
          : undefined),
      existing.sourceQuote,
      existing.sourceSpan,
    );

    const strongerVerification =
      existing.verificationStatus === 'verified' || req.verificationStatus === 'verified'
        ? 'verified'
        : existing.verificationStatus;

    mergedMap.set(key, {
      ...existing,
      verificationStatus: strongerVerification,
      suggestedClarification: existing.suggestedClarification ?? req.suggestedClarification,
      sourceOccurrences: combinedOccurrences,
    });
  }

  return Array.from(mergedMap.values());
}

/**
 * Merges duplicate MissingDecision entries by stable ID or normalized category+label,
 * retaining the highest priority.
 */
export function deduplicateMissingDecisions(
  decisions: readonly MissingDecision[],
): MissingDecision[] {
  const byId = new Map<string, MissingDecision>();

  for (const decision of decisions) {
    const key =
      decision.id || `${normalizeKeyPart(decision.category)}::${normalizeKeyPart(decision.label)}`;
    const existing = byId.get(key);

    if (!existing) {
      byId.set(key, { ...decision, sourceQuote: null });
      continue;
    }

    const keepIncomingPriority =
      PRIORITY_RANK[decision.priority] > PRIORITY_RANK[existing.priority];
    byId.set(key, {
      ...existing,
      priority: keepIncomingPriority ? decision.priority : existing.priority,
      sourceQuote: null,
    });
  }

  return Array.from(byId.values());
}
