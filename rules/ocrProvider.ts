import { buildBriefFromAnalysis } from '../src/lib/briefBuilder';
import type {
  AnalysisResult,
  DocumentExtractionMetadata,
  DocumentSegment,
  PdfExtractionStage,
  Requirement,
} from '../src/lib/types';
import { buildTrustSummary } from './traceability';

export const MAX_PDF_PAGES = 50;
export const MAX_OCR_PAGES = 20;
export const OCR_DEFAULT_DPI = 200;
export const OCR_MAX_DPI = 300;
export const OCR_DEFAULT_TIMEOUT_MS = 25_000;
export const LOW_OCR_CONFIDENCE_THRESHOLD = 65;

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  confidence: number | null;
  detectedOrientation?: number;
  warnings?: string[];
}

export interface PdfOcrProvider {
  readonly id: string;
  readonly isExternalThirdParty: boolean;
  extractPagesOcr(input: {
    pdfBytes: Uint8Array;
    pageNumbers: readonly number[];
    dpi: number;
    timeoutMs: number;
    signal?: AbortSignal;
  }): Promise<{
    pages: OcrPageResult[];
    warnings: string[];
  }>;
}

export interface PdfExtractionProgress {
  stage: PdfExtractionStage;
  message: string;
  totalPages?: number;
  pagesRequiringOcr?: number[];
}

export interface PageTextQualityResult {
  sufficient: boolean;
  meaningfulChars: number;
  wordCount: number;
  printableRatio: number;
  reason?: 'empty_page' | 'image_only_page' | 'low_text_density' | 'garbled_encoding';
}

/**
 * Evaluates native PDF page text beyond emptiness checks: detects garbled encoding,
 * isolated watermark numbers, and image-only scanned pages requiring OCR fallback.
 */
export function evaluateExtractedPageQuality(
  text: string,
  hasImageXObject = false,
): PageTextQualityResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      sufficient: false,
      meaningfulChars: 0,
      wordCount: 0,
      printableRatio: 1,
      reason: hasImageXObject ? 'image_only_page' : 'empty_page',
    };
  }

  let printableCount = 0;
  let alnumCount = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    const ch = trimmed[i]!;
    if ((code >= 32 && code <= 126) || code >= 160 || ch === '\n' || ch === '\t') {
      printableCount += 1;
    }
    if (/[\p{L}\p{N}]/u.test(ch)) {
      alnumCount += 1;
    }
  }

  const printableRatio = printableCount / Math.max(trimmed.length, 1);
  const words = trimmed.match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const wordCount = words.length;

  if (printableRatio < 0.72) {
    return {
      sufficient: false,
      meaningfulChars: alnumCount,
      wordCount,
      printableRatio,
      reason: 'garbled_encoding',
    };
  }

  if (alnumCount < 8 || wordCount < 2) {
    return {
      sufficient: false,
      meaningfulChars: alnumCount,
      wordCount,
      printableRatio,
      reason: hasImageXObject ? 'image_only_page' : 'low_text_density',
    };
  }

  return {
    sufficient: true,
    meaningfulChars: alnumCount,
    wordCount,
    printableRatio,
  };
}

/**
 * Conservatively demotes Confirmed requirements derived from low-confidence OCR pages
 * so unverified OCR guesses are never presented as established facts.
 */
export function applyOcrConfidenceSafeguards(
  analysis: AnalysisResult,
  segments: readonly DocumentSegment[],
  metadata?: DocumentExtractionMetadata,
): AnalysisResult {
  if (!metadata || metadata.lowConfidencePages.length === 0) {
    return analysis;
  }

  const lowPages = new Set(metadata.lowConfidencePages);
  const lowConfidenceSegs = segments.filter(
    (seg) => seg.pageNumber !== undefined && lowPages.has(seg.pageNumber),
  );

  if (lowConfidenceSegs.length === 0) {
    return analysis;
  }

  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  let demotedCount = 0;

  const updatedReqs: Requirement[] = analysis.requirements.map((req) => {
    if (req.classification !== 'Confirmed' || !req.sourceQuote) {
      return req;
    }
    const qNorm = norm(req.sourceQuote);
    const matchedLowSeg = lowConfidenceSegs.find((seg) => norm(seg.text).includes(qNorm));
    if (!matchedLowSeg) {
      return req;
    }

    demotedCount += 1;
    const pageLabel = matchedLowSeg.pageNumber ?? '?';
    const confLabel =
      matchedLowSeg.ocrConfidence !== null && matchedLowSeg.ocrConfidence !== undefined
        ? `${Math.round(matchedLowSeg.ocrConfidence)}%`
        : 'low';

    return {
      ...req,
      classification: 'Unclear',
      verificationStatus: 'unverified',
      approvalStatus: 'Pending',
      explanation: `${req.explanation} Demoted from Confirmed because Page ${pageLabel} relied on low-confidence OCR (${confLabel}).`,
      suggestedClarification: `Manually confirm "${req.sourceQuote}" against Page ${pageLabel} of the original scanned PDF.`,
    };
  });

  const warningText = `Low-confidence OCR on page(s) ${metadata.lowConfidencePages.join(', ')}: ${demotedCount} extracted requirement(s) were kept as Unclear/unverified for manual review.`;

  const updatedVerification = {
    ...analysis.verification,
    demotedCount: analysis.verification.demotedCount + demotedCount,
    allConfirmedVerified: updatedReqs
      .filter((r) => r.classification === 'Confirmed')
      .every((r) => r.verificationStatus === 'verified' && Boolean(r.sourceQuote)),
  };

  const nextBrief = buildBriefFromAnalysis(
    analysis.projectType,
    updatedReqs,
    analysis.missingDecisions,
  );
  const nextTrust = buildTrustSummary(
    updatedReqs,
    analysis.missingDecisions,
    analysis.conflicts ?? [],
    updatedVerification,
    { rulesOnlyFallback: analysis.reviewLevel === 'rules_only' },
  );

  return {
    ...analysis,
    requirements: updatedReqs,
    brief: nextBrief,
    verification: updatedVerification,
    trustSummary: nextTrust,
    warnings: [...analysis.warnings, warningText],
  };
}
