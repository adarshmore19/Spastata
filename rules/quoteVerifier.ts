import type { QuoteVerificationResult, Requirement, VerificationSummary } from '../src/lib/types';

const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

const PUNCTUATION_MAP: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201B': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u2013': '-',
  '\u2014': '-',
};

interface NormalizedTextWithMap {
  normalized: string;
  /** Maps each index in `normalized` to its original character index in `original`. */
  startMap: number[];
  /** Maps each index in `normalized` to the exclusive original end index of that character/run. */
  endMap: number[];
}

function normalizeChar(ch: string): string {
  return PUNCTUATION_MAP[ch] ?? ch;
}

/**
 * Normalizes runs of whitespace to single spaces and canonicalizes Unicode punctuation
 * while retaining exact start/end offsets into the original string.
 */
export function buildNormalizedIndexMap(original: string): NormalizedTextWithMap {
  let normalized = '';
  const startMap: number[] = [];
  const endMap: number[] = [];

  let i = 0;
  while (i < original.length) {
    const ch = original[i]!;
    if (/\s/.test(ch)) {
      const runStart = i;
      while (i < original.length && /\s/.test(original[i]!)) {
        i++;
      }
      if (normalized.length > 0 && i < original.length) {
        normalized += ' ';
        startMap.push(runStart);
        endMap.push(i);
      }
      continue;
    }

    normalized += normalizeChar(ch);
    startMap.push(i);
    endMap.push(i + 1);
    i++;
  }

  return { normalized, startMap, endMap };
}

function normalizeQuoteString(quote: string): string {
  return quote.trim().replace(/\s+/g, ' ').split('').map(normalizeChar).join('');
}

function hasValidTokenBoundaries(originalText: string, start: number, end: number): boolean {
  const firstChar = originalText[start] ?? '';
  const prevChar = start > 0 ? (originalText[start - 1] ?? '') : '';
  if (WORD_CHAR_RE.test(firstChar) && WORD_CHAR_RE.test(prevChar)) {
    return false;
  }

  const lastChar = end > 0 ? (originalText[end - 1] ?? '') : '';
  const nextChar = end < originalText.length ? (originalText[end] ?? '') : '';
  if (WORD_CHAR_RE.test(lastChar) && WORD_CHAR_RE.test(nextChar)) {
    return false;
  }

  return true;
}

function findValidSpan(
  haystack: string,
  needle: string,
  originalText: string,
  toOriginalRange: (matchStart: number, matchEnd: number) => { start: number; end: number },
  occurrenceIndex: number,
): { start: number; end: number } | null {
  if (!needle) return null;

  const validSpans: Array<{ start: number; end: number }> = [];
  let searchFrom = 0;

  while (searchFrom <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, searchFrom);
    if (idx === -1) break;

    const range = toOriginalRange(idx, idx + needle.length);
    if (hasValidTokenBoundaries(originalText, range.start, range.end)) {
      validSpans.push(range);
    }
    searchFrom = idx + 1;
  }

  if (validSpans.length === 0) return null;
  const targetIdx = Math.min(Math.max(0, occurrenceIndex), validSpans.length - 1);
  return validSpans[targetIdx] ?? null;
}

export interface VerifyQuoteOptions {
  occurrenceIndex?: number;
}

/**
 * Verifies deterministically whether a candidate sourceQuote exists in originalText.
 * Uses exact, whitespace/punctuation-normalized, or case-insensitive substring matching
 * with word-boundary checks. Never uses fuzzy matching.
 */
export function verifyQuote(
  originalText: string,
  sourceQuote: string | null,
  options: VerifyQuoteOptions = {},
): QuoteVerificationResult {
  const occurrenceIndex = options.occurrenceIndex ?? 0;

  if (!originalText || !sourceQuote || !sourceQuote.trim()) {
    return {
      valid: false,
      normalizedMatch: false,
      matchType: 'none',
      startIndex: null,
      endIndex: null,
      matchedQuote: null,
      reason: 'Source quote is empty or missing.',
    };
  }

  const exactSpan = findValidSpan(
    originalText,
    sourceQuote,
    originalText,
    (start, end) => ({ start, end }),
    occurrenceIndex,
  );
  if (exactSpan) {
    return {
      valid: true,
      normalizedMatch: false,
      matchType: 'exact',
      startIndex: exactSpan.start,
      endIndex: exactSpan.end,
      matchedQuote: originalText.slice(exactSpan.start, exactSpan.end),
      reason: 'Exact verbatim substring match.',
    };
  }

  const normText = buildNormalizedIndexMap(originalText);
  const normQuote = normalizeQuoteString(sourceQuote);

  const mapNormSpan = (matchStart: number, matchEnd: number) => ({
    start: normText.startMap[matchStart] ?? 0,
    end: normText.endMap[matchEnd - 1] ?? originalText.length,
  });

  const normalizedSpan = findValidSpan(
    normText.normalized,
    normQuote,
    originalText,
    mapNormSpan,
    occurrenceIndex,
  );
  if (normalizedSpan) {
    return {
      valid: true,
      normalizedMatch: true,
      matchType: 'whitespace_normalized',
      startIndex: normalizedSpan.start,
      endIndex: normalizedSpan.end,
      matchedQuote: originalText.slice(normalizedSpan.start, normalizedSpan.end),
      reason: 'Exact match after whitespace and punctuation normalization.',
    };
  }

  const lowerSpan = findValidSpan(
    normText.normalized.toLowerCase(),
    normQuote.toLowerCase(),
    originalText,
    mapNormSpan,
    occurrenceIndex,
  );
  if (lowerSpan) {
    return {
      valid: true,
      normalizedMatch: true,
      matchType: 'case_insensitive',
      startIndex: lowerSpan.start,
      endIndex: lowerSpan.end,
      matchedQuote: originalText.slice(lowerSpan.start, lowerSpan.end),
      reason: 'Case-insensitive normalized substring match.',
    };
  }

  return {
    valid: false,
    normalizedMatch: false,
    matchType: 'none',
    startIndex: null,
    endIndex: null,
    matchedQuote: null,
    reason: `Quote "${sourceQuote}" was not found as a valid bounded substring in the original request.`,
  };
}

export interface CandidateRequirement extends Requirement {
  fallbackQuote?: string;
}

export interface BatchVerificationOutput {
  verified: Requirement[];
  summary: VerificationSummary;
}

/**
 * Verifies every Confirmed and Unclear requirement against originalText.
 * Unverified Confirmed items are demoted to Unclear only if valid fallback evidence exists;
 * otherwise unverified items are discarded. Missing items keep sourceQuote: null.
 */
export function verifyRequirementsQuotes(
  originalText: string,
  candidates: readonly CandidateRequirement[],
): BatchVerificationOutput {
  const verified: Requirement[] = [];
  let totalChecked = 0;
  let verifiedCount = 0;
  let demotedCount = 0;
  let discardedCount = 0;

  for (const candidate of candidates) {
    if (candidate.classification === 'Missing') {
      verified.push({
        ...candidate,
        sourceQuote: null,
      });
      continue;
    }

    totalChecked++;
    const check = verifyQuote(originalText, candidate.sourceQuote);

    if (check.valid && check.matchedQuote && check.startIndex !== null && check.endIndex !== null) {
      verifiedCount++;
      const { fallbackQuote: _ignored, ...clean } = candidate;
      verified.push({
        ...clean,
        sourceQuote: check.matchedQuote,
        verificationStatus: 'verified',
        sourceSpan: { start: check.startIndex, end: check.endIndex },
      });
      continue;
    }

    if (candidate.fallbackQuote) {
      const fallbackCheck = verifyQuote(originalText, candidate.fallbackQuote);
      if (
        fallbackCheck.valid &&
        fallbackCheck.matchedQuote &&
        fallbackCheck.startIndex !== null &&
        fallbackCheck.endIndex !== null
      ) {
        demotedCount++;
        verifiedCount++;
        const { fallbackQuote: _ignored, ...clean } = candidate;
        verified.push({
          ...clean,
          classification: 'Unclear',
          sourceQuote: fallbackCheck.matchedQuote,
          explanation: `${candidate.explanation} (Demoted from Confirmed: ${check.reason})`,
          verificationStatus: 'verified',
          sourceSpan: { start: fallbackCheck.startIndex, end: fallbackCheck.endIndex },
        });
        continue;
      }
    }

    discardedCount++;
  }

  const allConfirmedVerified = verified
    .filter((item) => item.classification === 'Confirmed')
    .every((item) => item.verificationStatus === 'verified' && Boolean(item.sourceQuote));

  return {
    verified,
    summary: {
      totalChecked,
      verifiedCount,
      demotedCount,
      discardedCount,
      allConfirmedVerified,
    },
  };
}
