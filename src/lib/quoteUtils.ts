import type { Classification, Requirement } from './types';

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Verifies whether a quoted phrase exists verbatim in the original request text
 * (allowing whitespace normalization across line breaks).
 */
export function verifyQuoteInText(originalText: string, sourceQuote: string | null): boolean {
  if (!sourceQuote || !sourceQuote.trim()) {
    return false;
  }
  if (originalText.includes(sourceQuote)) {
    return true;
  }
  return normalizeWhitespace(originalText).includes(normalizeWhitespace(sourceQuote));
}

export interface TextHighlightSegment {
  text: string;
  start: number;
  end: number;
  classification: Extract<Classification, 'Confirmed' | 'Unclear'> | null;
  requirementIds: string[];
}

interface CandidateMatch {
  start: number;
  end: number;
  classification: Extract<Classification, 'Confirmed' | 'Unclear'>;
  requirementId: string;
}

function findAllOccurrences(haystack: string, needle: string): number[] {
  const indices: number[] = [];
  if (!needle) return indices;

  let fromIndex = 0;
  while (fromIndex <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, fromIndex);
    if (idx === -1) break;
    indices.push(idx);
    fromIndex = idx + Math.max(1, needle.length);
  }
  return indices;
}

/**
 * Splits originalText into contiguous segments without modifying a single character.
 * Handles duplicate quotes by assigning successive items with the same quote to
 * successive occurrences when available, and attaches all matching requirement IDs.
 */
export function buildHighlightedSegments(
  originalText: string,
  requirements: readonly Requirement[],
): TextHighlightSegment[] {
  if (!originalText) {
    return [];
  }

  const quotable = requirements.filter(
    (
      req,
    ): req is Requirement & {
      classification: 'Confirmed' | 'Unclear';
      sourceQuote: string;
    } =>
      (req.classification === 'Confirmed' || req.classification === 'Unclear') &&
      typeof req.sourceQuote === 'string' &&
      req.sourceQuote.trim().length > 0,
  );

  // Track which occurrence index has been claimed for identical quotes so duplicate phrases highlight distinctly.
  const quoteOccurrenceCursor = new Map<string, number>();
  const matches: CandidateMatch[] = [];

  for (const req of quotable) {
    const quote = req.sourceQuote;
    const occurrences = findAllOccurrences(originalText, quote);
    if (occurrences.length === 0) continue;

    const usedCount = quoteOccurrenceCursor.get(quote) ?? 0;
    const chosenStart = occurrences[Math.min(usedCount, occurrences.length - 1)];
    quoteOccurrenceCursor.set(quote, usedCount + 1);

    if (chosenStart !== undefined) {
      matches.push({
        start: chosenStart,
        end: chosenStart + quote.length,
        classification: req.classification,
        requirementId: req.id,
      });
    }
  }

  if (matches.length === 0) {
    return [
      {
        text: originalText,
        start: 0,
        end: originalText.length,
        classification: null,
        requirementIds: [],
      },
    ];
  }

  // Sort earlier start first; for identical starts, longer quote wins primary span.
  matches.sort((a, b) => a.start - b.start || b.end - a.end);

  const merged: Array<CandidateMatch & { requirementIds: string[] }> = [];
  for (const match of matches) {
    const prev = merged[merged.length - 1];
    if (!prev || match.start >= prev.end) {
      merged.push({ ...match, requirementIds: [match.requirementId] });
      continue;
    }

    // Same or overlapping span: attach requirementId to the active span without duplicating characters.
    if (!prev.requirementIds.includes(match.requirementId)) {
      prev.requirementIds.push(match.requirementId);
    }
    if (match.end > prev.end) {
      prev.end = match.end;
    }
    // Confirmed takes visual precedence over Unclear on shared span.
    if (match.classification === 'Confirmed') {
      prev.classification = 'Confirmed';
    }
  }

  const segments: TextHighlightSegment[] = [];
  let cursor = 0;

  for (const span of merged) {
    if (span.start > cursor) {
      segments.push({
        text: originalText.slice(cursor, span.start),
        start: cursor,
        end: span.start,
        classification: null,
        requirementIds: [],
      });
    }
    segments.push({
      text: originalText.slice(span.start, span.end),
      start: span.start,
      end: span.end,
      classification: span.classification,
      requirementIds: span.requirementIds,
    });
    cursor = span.end;
  }

  if (cursor < originalText.length) {
    segments.push({
      text: originalText.slice(cursor),
      start: cursor,
      end: originalText.length,
      classification: null,
      requirementIds: [],
    });
  }

  return segments;
}
