import type {
  DocumentExtractionMetadata,
  DocumentSegment,
  EmailMetadata,
  SupportedDocumentFormat,
} from '../src/lib/types';
import {
  evaluateExtractedPageQuality,
  LOW_OCR_CONFIDENCE_THRESHOLD,
  MAX_OCR_PAGES,
  MAX_PDF_PAGES,
  OCR_DEFAULT_DPI,
  OCR_DEFAULT_TIMEOUT_MS,
  OCR_MAX_DPI,
  type PdfExtractionProgress,
  type PdfOcrProvider,
} from './ocrProvider';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_DECOMPRESSED_STREAM_BYTES = 15 * 1024 * 1024; // 15 MB anti-bomb ceiling

const EXECUTABLE_OR_ACTIVE_EXT = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'sh',
  'bash',
  'ps1',
  'vbs',
  'js',
  'mjs',
  'cjs',
  'ts',
  'jar',
  'msi',
  'app',
  'com',
  'scr',
  'pif',
  'html',
  'htm',
  'svg',
]);

export class DocumentSecurityError extends Error {
  constructor(
    public readonly code:
      | 'FILE_TOO_LARGE'
      | 'UNSUPPORTED_FORMAT'
      | 'DANGEROUS_FILE'
      | 'INVALID_SIGNATURE'
      | 'CORRUPT_DOCUMENT'
      | 'PASSWORD_PROTECTED'
      | 'PAGE_LIMIT_EXCEEDED'
      | 'OCR_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'DocumentSecurityError';
  }
}

export interface ParsedDocumentOutput {
  sanitizedFileName: string;
  format: SupportedDocumentFormat;
  mimeType: string;
  sizeBytes: number;
  fileHash: string;
  extractedText: string;
  segments: DocumentSegment[];
  pageCount?: number;
  headingCount?: number;
  emailMeta?: EmailMetadata;
  extractionMetadata?: DocumentExtractionMetadata;
}

export interface ParsePdfOptions {
  ocrProvider?: PdfOcrProvider | null;
  ocrDpi?: number;
  ocrTimeoutMs?: number;
  ocrMaxPages?: number;
  onProgress?: (progress: PdfExtractionProgress) => void;
}

export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? 'document.txt';
  const cleaned = base
    .replace(/[^\w.\-\s]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim();
  return cleaned.slice(0, 120) || 'document.txt';
}

function detectFormatFromExtension(fileName: string): SupportedDocumentFormat | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (EXECUTABLE_OR_ACTIVE_EXT.has(ext)) {
    throw new DocumentSecurityError(
      'DANGEROUS_FILE',
      `Executable or active content file (.${ext}) is blocked for security.`,
    );
  }
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'txt') return 'txt';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (ext === 'eml') return 'eml';
  if (ext === 'csv') return 'csv';
  return null;
}

function assertSafeSignatures(bytes: Uint8Array, format: SupportedDocumentFormat): void {
  if (bytes.length === 0) {
    throw new DocumentSecurityError('CORRUPT_DOCUMENT', 'Uploaded document is empty.');
  }
  if (bytes.length > MAX_DOCUMENT_BYTES) {
    throw new DocumentSecurityError(
      'FILE_TOO_LARGE',
      `Document exceeds the ${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB upload limit.`,
    );
  }

  // Block PE (MZ), ELF (\x7fELF), Mach-O, and Unix shebang scripts regardless of extension
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    throw new DocumentSecurityError('DANGEROUS_FILE', 'Executable PE binary header rejected.');
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    throw new DocumentSecurityError('DANGEROUS_FILE', 'Executable ELF binary header rejected.');
  }
  if (bytes.length >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) {
    throw new DocumentSecurityError('DANGEROUS_FILE', 'Executable script shebang rejected.');
  }

  const headText = new TextDecoder('latin1').decode(bytes.slice(0, 16));
  if (format === 'pdf' && !headText.startsWith('%PDF-')) {
    throw new DocumentSecurityError(
      'INVALID_SIGNATURE',
      'File extension is .pdf but binary header does not match %PDF-.',
    );
  }
  if (format === 'docx' && !(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    throw new DocumentSecurityError(
      'INVALID_SIGNATURE',
      'File extension is .docx but binary header does not match PK ZIP archive.',
    );
  }
}

export function sanitizeExtractedText(text: string): string {
  return text
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, ' ')
    .split('\0')
    .join('')
    .replace(/\r\n/g, '\n')
    .trim();
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

async function decompressBytes(
  data: Uint8Array,
  format: 'deflate' | 'deflate-raw',
  maxOutputBytes = MAX_DECOMPRESSED_STREAM_BYTES,
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new DocumentSecurityError('CORRUPT_DOCUMENT', 'Compressed stream decoder unavailable.');
  }
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);

  // Track and handle write/close rejections so stream errors (e.g. Z_DATA_ERROR)
  // never leak an unhandled rejection that crashes the Node.js process.
  const writePromise = (async () => {
    try {
      await writer.write(copy);
      await writer.close();
    } catch {
      // Stream errors are surfaced deterministically via reader.read() below.
    } finally {
      writer.releaseLock();
    }
  })();

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.length;
        if (total > maxOutputBytes || (data.byteLength >= 1024 && total > data.byteLength * 100)) {
          await reader.cancel().catch(() => undefined);
          throw new DocumentSecurityError(
            'CORRUPT_DOCUMENT',
            'Compressed stream exceeded safe expansion bounds (possible decompression bomb).',
          );
        }
        chunks.push(value);
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => undefined);
    throw err;
  } finally {
    reader.releaseLock();
    await writePromise;
  }

  const out = new Uint8Array(total);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\([0-7]{1,3})/g, (_m, oct: string) => String.fromCharCode(Number.parseInt(oct, 8)))
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextOperatorsFromPdfContent(content: string): string[] {
  const lines: string[] = [];
  // Strip inline image binary sections (`BI ... ID ... EI`) so random pixels never parse as text
  const cleanedContent = content.replace(/\bBI\b[\s\S]*?\bEI\b/g, ' ');
  // Match simple `(text) Tj`, array `[(text) -20 (more)] TJ`, and `'`/`"` string operators
  const tokenRe = /\(([^()]*(?:\\.[^()]*)*)\)\s*(?:Tj|'|")|\[([\s\S]*?)\]\s*TJ/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(cleanedContent)) !== null) {
    if (match[1] !== undefined) {
      const cleaned = unescapePdfString(match[1]).trim();
      if (cleaned) lines.push(cleaned);
    } else if (match[2] !== undefined) {
      const innerRe = /\(([^()]*(?:\\.[^()]*)*)\)/g;
      const parts: string[] = [];
      let sub: RegExpExecArray | null;
      while ((sub = innerRe.exec(match[2])) !== null) {
        if (sub[1]) parts.push(unescapePdfString(sub[1]));
      }
      const joined = parts.join('').trim();
      if (joined) lines.push(joined);
    }
  }
  return lines;
}

async function decodePdfStreamBody(
  streamContainer: string,
  cumulativeDecodedBytes: { count: number },
): Promise<string> {
  const streamMatch = /stream\r?\n([\s\S]*?)endstream/.exec(streamContainer);
  if (!streamMatch) return '';
  const streamBody = streamMatch[1] ?? '';
  const dictWindow = streamContainer.slice(0, streamMatch.index);
  const isFlate = /\/FlateDecode\b/.test(dictWindow);
  const isImage = /\/Subtype\s*\/Image\b/.test(dictWindow);
  if (isImage) return '';

  if (!isFlate) {
    return streamBody;
  }

  const rawBytes = new Uint8Array(streamBody.length);
  for (let i = 0; i < streamBody.length; i++) {
    rawBytes[i] = streamBody.charCodeAt(i) & 0xff;
  }
  const remainingBudget = Math.max(
    1024,
    MAX_DECOMPRESSED_STREAM_BYTES - cumulativeDecodedBytes.count,
  );
  let inflated: Uint8Array | null = null;
  try {
    inflated = await decompressBytes(rawBytes, 'deflate', remainingBudget);
  } catch (err) {
    if (err instanceof DocumentSecurityError) throw err;
    // Some PDF generators include a trailing EOL before `endstream` or omit the 2-byte zlib header.
    const trimmedBody = streamBody.replace(/\r?\n$/, '');
    const trimmedBytes =
      trimmedBody.length !== streamBody.length
        ? rawBytes.subarray(0, trimmedBody.length)
        : rawBytes;
    try {
      inflated = await decompressBytes(trimmedBytes, 'deflate', remainingBudget);
    } catch (retryErr) {
      if (retryErr instanceof DocumentSecurityError) throw retryErr;
      inflated = await decompressBytes(trimmedBytes, 'deflate-raw', remainingBudget);
    }
  }
  cumulativeDecodedBytes.count += inflated.length;
  return new TextDecoder('latin1').decode(inflated);
}

interface PdfPageInspectResult {
  pageNumber: number;
  nativeText: string;
  hasImageXObject: boolean;
  sufficientNative: boolean;
  qualityReason?: string;
}

async function extractNativePdfPages(raw: string): Promise<{
  pages: PdfPageInspectResult[];
  pageCount: number;
}> {
  const objects = new Map<number, string>();
  const objRe = /(?:^|\r?\n)(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj\b/g;
  let objMatch: RegExpExecArray | null;
  while ((objMatch = objRe.exec(raw)) !== null) {
    const objId = Number.parseInt(objMatch[1] ?? '0', 10);
    if (objId > 0) {
      objects.set(objId, objMatch[2] ?? '');
    }
  }

  if (objects.size === 0 && !/\/Type\s*\/Page\b/.test(raw) && !/stream\r?\n/.test(raw)) {
    throw new DocumentSecurityError(
      'CORRUPT_DOCUMENT',
      'Corrupted or invalid PDF file: no valid objects, pages, or content streams found.',
    );
  }

  // Collect leaf Page objects (exclude /Type /Pages parent tree nodes)
  const leafPageBodies: string[] = [];
  for (const [, body] of objects.entries()) {
    const isLeafPage = /\/Type\s*\/Page\b(?![sS])/.test(body);
    if (isLeafPage) {
      leafPageBodies.push(body);
    }
  }

  const countHintMatch = /\/Type\s*\/Pages\b[\s\S]*?\/Count\s+(\d+)/.exec(raw);
  const declaredCount = countHintMatch?.[1] ? Number.parseInt(countHintMatch[1], 10) : 0;

  if (declaredCount > MAX_PDF_PAGES || leafPageBodies.length > MAX_PDF_PAGES) {
    throw new DocumentSecurityError(
      'PAGE_LIMIT_EXCEEDED',
      `PDF exceeds the ${MAX_PDF_PAGES}-page maximum ingestion limit.`,
    );
  }

  const cumulativeDecoded = { count: 0 };
  const pages: PdfPageInspectResult[] = [];

  if (leafPageBodies.length > 0) {
    for (let i = 0; i < leafPageBodies.length; i++) {
      const pageBody = leafPageBodies[i]!;
      const refIds: number[] = [];

      const singleRef = /\/Contents\s+(\d+)\s+\d+\s+R\b/.exec(pageBody);
      if (singleRef?.[1]) {
        refIds.push(Number.parseInt(singleRef[1], 10));
      } else {
        const arrayRef = /\/Contents\s*\[([^\]]*)\]/.exec(pageBody);
        if (arrayRef?.[1]) {
          for (const m of arrayRef[1].matchAll(/(\d+)\s+\d+\s+R\b/g)) {
            if (m[1]) refIds.push(Number.parseInt(m[1], 10));
          }
        }
      }

      // Check inline or referenced image XObjects to detect scanned pages
      let hasImageXObject = /\/Subtype\s*\/Image\b/.test(pageBody);
      const xObjectBlock = /\/XObject\s*<<([^>]*)>>/.exec(pageBody);
      if (xObjectBlock?.[1]) {
        for (const m of xObjectBlock[1].matchAll(/(\d+)\s+\d+\s+R\b/g)) {
          const xObj = objects.get(Number.parseInt(m[1] ?? '0', 10));
          if (xObj && /\/Subtype\s*\/Image\b/.test(xObj)) {
            hasImageXObject = true;
          }
        }
      }

      const pageLines: string[] = [];
      for (const contentObjId of refIds) {
        const streamContainer = objects.get(contentObjId);
        if (!streamContainer) continue;
        try {
          const decoded = await decodePdfStreamBody(streamContainer, cumulativeDecoded);
          pageLines.push(...extractTextOperatorsFromPdfContent(decoded));
        } catch (err) {
          if (err instanceof DocumentSecurityError) throw err;
        }
      }

      const nativeText = sanitizeExtractedText(pageLines.join('\n'));
      const quality = evaluateExtractedPageQuality(nativeText, hasImageXObject);
      pages.push({
        pageNumber: i + 1,
        nativeText,
        hasImageXObject,
        sufficientNative: quality.sufficient,
        qualityReason: quality.reason,
      });
    }
  } else {
    // Fallback for flat stream PDFs lacking an explicit /Page object table
    const streamRe = /stream\r?\n([\s\S]*?)endstream/g;
    let match: RegExpExecArray | null;
    let pIdx = 0;
    while ((match = streamRe.exec(raw)) !== null) {
      const windowStart = Math.max(0, match.index - 220);
      const fullSlice = raw.slice(windowStart, match.index + match[0].length);
      if (/\/Subtype\s*\/Image\b/.test(fullSlice)) {
        pIdx += 1;
        pages.push({
          pageNumber: pIdx,
          nativeText: '',
          hasImageXObject: true,
          sufficientNative: false,
          qualityReason: 'image_only_page',
        });
        continue;
      }
      try {
        const decoded = await decodePdfStreamBody(fullSlice, cumulativeDecoded);
        const lines = extractTextOperatorsFromPdfContent(decoded);
        if (lines.length > 0) {
          pIdx += 1;
          const nativeText = sanitizeExtractedText(lines.join('\n'));
          const quality = evaluateExtractedPageQuality(nativeText, false);
          pages.push({
            pageNumber: pIdx,
            nativeText,
            hasImageXObject: false,
            sufficientNative: quality.sufficient,
            qualityReason: quality.reason,
          });
        }
      } catch (err) {
        if (err instanceof DocumentSecurityError) throw err;
      }
    }

    if (pages.length === 0) {
      const fallbackLines = extractTextOperatorsFromPdfContent(raw);
      if (fallbackLines.length > 0) {
        const nativeText = sanitizeExtractedText(fallbackLines.join('\n'));
        const quality = evaluateExtractedPageQuality(nativeText, false);
        pages.push({
          pageNumber: 1,
          nativeText,
          hasImageXObject: false,
          sufficientNative: quality.sufficient,
          qualityReason: quality.reason,
        });
      }
    }
  }

  const pageCount = Math.max(pages.length, declaredCount);
  if (pageCount === 0 && pages.length === 0) {
    throw new DocumentSecurityError(
      'CORRUPT_DOCUMENT',
      'Empty PDF document: contains 0 pages and no extractable content.',
    );
  }

  return { pages, pageCount };
}

async function parsePdfBytes(
  bytes: Uint8Array,
  options: ParsePdfOptions = {},
): Promise<{
  text: string;
  segments: DocumentSegment[];
  pageCount: number;
  extractionMetadata: DocumentExtractionMetadata;
}> {
  options.onProgress?.({
    stage: 'extracting_pdf_text',
    message: 'Inspecting PDF structure and extracting native text...',
  });

  const raw = new TextDecoder('latin1').decode(bytes);

  // Detect PDF encryption / password protection before parsing streams
  if (/\/Encrypt\s+(?:\d+\s+\d+\s+R|<<)/.test(raw) || /\/Filter\s*\/Standard\b/.test(raw)) {
    options.onProgress?.({
      stage: 'extraction_failed',
      message: 'Encrypted or password-protected PDF detected.',
    });
    throw new DocumentSecurityError(
      'PASSWORD_PROTECTED',
      'Password-protected or encrypted PDF detected. Remove the PDF password before uploading.',
    );
  }

  const { pages, pageCount } = await extractNativePdfPages(raw);
  const pagesRequiringOcr = pages.filter((p) => !p.sufficientNative).map((p) => p.pageNumber);
  const warnings: string[] = [];

  if (pagesRequiringOcr.length === 0) {
    const segments: DocumentSegment[] = pages.map((p, idx) => ({
      id: `seg-p${p.pageNumber}`,
      index: idx,
      pageNumber: p.pageNumber,
      text: p.nativeText,
      extractionSource: 'native',
    }));
    const text = segments.map((s) => s.text).join('\n\n');
    return {
      text,
      segments,
      pageCount,
      extractionMetadata: {
        method: 'native',
        ocrConfidence: null,
        pagesRequiringOcr: [],
        lowConfidencePages: [],
        warnings: [],
        sufficientForAnalysis: evaluateExtractedPageQuality(text).sufficient,
      },
    };
  }

  options.onProgress?.({
    stage: 'scanned_pages_detected',
    message: `Detected ${pagesRequiringOcr.length} scanned or low-text page(s): ${pagesRequiringOcr.join(', ')}.`,
    totalPages: pageCount,
    pagesRequiringOcr,
  });

  const maxOcrPages = Math.min(options.ocrMaxPages ?? MAX_OCR_PAGES, MAX_OCR_PAGES);
  const ocrTargetPages = pagesRequiringOcr.slice(0, maxOcrPages);
  if (pagesRequiringOcr.length > maxOcrPages) {
    warnings.push(
      `OCR processed the first ${maxOcrPages} scanned pages; remaining scanned page(s) (${pagesRequiringOcr.slice(maxOcrPages).join(', ')}) were skipped due to page limits.`,
    );
  }

  const ocrByPage = new Map<number, { text: string; confidence: number | null }>();
  let usedOcrProviderId: string | undefined;

  if (options.ocrProvider) {
    usedOcrProviderId = options.ocrProvider.id;
    options.onProgress?.({
      stage: 'running_ocr',
      message: `Running OCR on ${ocrTargetPages.length} scanned page(s) (${ocrTargetPages.join(', ')})...`,
      totalPages: pageCount,
      pagesRequiringOcr: ocrTargetPages,
    });

    try {
      const dpi = Math.min(options.ocrDpi ?? OCR_DEFAULT_DPI, OCR_MAX_DPI);
      const timeoutMs = options.ocrTimeoutMs ?? OCR_DEFAULT_TIMEOUT_MS;
      const ocrOutput = await options.ocrProvider.extractPagesOcr({
        pdfBytes: bytes,
        pageNumbers: ocrTargetPages,
        dpi,
        timeoutMs,
      });
      warnings.push(...ocrOutput.warnings);
      for (const pageRes of ocrOutput.pages) {
        const cleanOcr = sanitizeExtractedText(pageRes.text);
        ocrByPage.set(pageRes.pageNumber, {
          text: cleanOcr,
          confidence: pageRes.confidence,
        });
        if (pageRes.warnings?.length) {
          warnings.push(...pageRes.warnings);
        }
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'OCR worker failed or timed out.';
      warnings.push(`OCR failed for page(s) ${ocrTargetPages.join(', ')}: ${reason}`);
    }
  } else {
    warnings.push(`No OCR engine available for scanned page(s): ${ocrTargetPages.join(', ')}.`);
  }

  const finalSegments: DocumentSegment[] = [];
  const lowConfidencePages: number[] = [];
  const failedOcrPages: number[] = [];
  const ocrConfidenceSamples: number[] = [];
  let nativeUsedCount = 0;
  let ocrUsedCount = 0;

  for (const page of pages) {
    if (page.sufficientNative) {
      nativeUsedCount += 1;
      finalSegments.push({
        id: `seg-p${page.pageNumber}`,
        index: finalSegments.length,
        pageNumber: page.pageNumber,
        text: page.nativeText,
        extractionSource: 'native',
      });
      continue;
    }

    const ocrEntry = ocrByPage.get(page.pageNumber);
    const ocrQuality = ocrEntry ? evaluateExtractedPageQuality(ocrEntry.text, false) : null;

    if (ocrEntry && ocrQuality && ocrQuality.sufficient) {
      ocrUsedCount += 1;
      if (ocrEntry.confidence !== null) {
        ocrConfidenceSamples.push(ocrEntry.confidence);
        if (ocrEntry.confidence < LOW_OCR_CONFIDENCE_THRESHOLD) {
          lowConfidencePages.push(page.pageNumber);
          warnings.push(
            `Low OCR confidence (${Math.round(ocrEntry.confidence)}%) on Page ${page.pageNumber}; verify recovered wording manually.`,
          );
        }
      }
      finalSegments.push({
        id: `seg-p${page.pageNumber}`,
        index: finalSegments.length,
        pageNumber: page.pageNumber,
        text: ocrEntry.text,
        extractionSource: 'ocr',
        ocrConfidence: ocrEntry.confidence,
        needsOcr: true,
      });
    } else {
      failedOcrPages.push(page.pageNumber);
    }
  }

  if (finalSegments.length === 0) {
    options.onProgress?.({
      stage: 'extraction_failed',
      message: `Extraction failed across page(s) ${pagesRequiringOcr.join(', ')}.`,
      totalPages: pageCount,
      pagesRequiringOcr,
    });
    const detail =
      warnings.join(' ') ||
      `Scanned page(s) ${pagesRequiringOcr.join(', ')} yielded no readable text.`;
    throw new DocumentSecurityError(
      'OCR_FAILED',
      `Could not recover readable text from PDF page(s) ${pagesRequiringOcr.join(', ')}. ${detail} Try uploading a clearer scan, configuring OCR, or exporting text-based PDF/DOCX.`,
    );
  }

  if (failedOcrPages.length > 0) {
    warnings.push(
      `Partial extraction: no usable text was recovered from page(s) ${failedOcrPages.join(', ')}.`,
    );
  }

  const avgConfidence =
    ocrConfidenceSamples.length > 0
      ? Number(
          (
            ocrConfidenceSamples.reduce((sum, val) => sum + val, 0) / ocrConfidenceSamples.length
          ).toFixed(1),
        )
      : null;

  const method =
    nativeUsedCount > 0 && ocrUsedCount > 0 ? 'hybrid' : ocrUsedCount > 0 ? 'ocr' : 'native';

  const hasAnyWarning =
    warnings.length > 0 || lowConfidencePages.length > 0 || failedOcrPages.length > 0;
  options.onProgress?.({
    stage: hasAnyWarning ? 'partial_extraction_warning' : 'ocr_completed',
    message: hasAnyWarning
      ? `Recovered text from ${finalSegments.length}/${pageCount} page(s) with warnings.`
      : `OCR completed across ${ocrUsedCount} scanned page(s).`,
    totalPages: pageCount,
    pagesRequiringOcr,
  });

  const combinedText = finalSegments.map((s) => s.text).join('\n\n');
  return {
    text: combinedText,
    segments: finalSegments,
    pageCount,
    extractionMetadata: {
      method,
      ocrConfidence: avgConfidence,
      pagesRequiringOcr,
      lowConfidencePages,
      warnings,
      sufficientForAnalysis: evaluateExtractedPageQuality(combinedText).sufficient,
      ocrProviderId: usedOcrProviderId,
    },
  };
}

function unescapeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function readZipEntry(bytes: Uint8Array, targetFileName: string): Promise<Uint8Array | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;

  while (pos + 30 <= bytes.length) {
    const sig = view.getUint32(pos, true);
    if (sig !== 0x04034b50) break;

    const method = view.getUint16(pos + 8, true);
    const compSize = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const nameStart = pos + 30;
    const dataStart = nameStart + nameLen + extraLen;
    if (dataStart + compSize > bytes.length) break;

    const entryName = new TextDecoder().decode(bytes.slice(nameStart, nameStart + nameLen));
    const entryBytes = bytes.slice(dataStart, dataStart + compSize);

    if (entryName === targetFileName) {
      if (method === 0) return entryBytes;
      if (method === 8) return decompressBytes(entryBytes, 'deflate-raw');
      throw new DocumentSecurityError('CORRUPT_DOCUMENT', 'Unsupported ZIP compression method.');
    }

    pos = dataStart + compSize;
  }

  // Fallback via Central Directory when local data descriptor sizes are zero
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const cdOffset = view.getUint32(i + 16, true);
      let cdPos = cdOffset;
      while (cdPos + 46 <= bytes.length && view.getUint32(cdPos, true) === 0x02014b50) {
        const method = view.getUint16(cdPos + 10, true);
        const compSize = view.getUint32(cdPos + 20, true);
        const nameLen = view.getUint16(cdPos + 28, true);
        const extraLen = view.getUint16(cdPos + 30, true);
        const commentLen = view.getUint16(cdPos + 32, true);
        const localOffset = view.getUint32(cdPos + 42, true);
        const entryName = new TextDecoder().decode(bytes.slice(cdPos + 46, cdPos + 46 + nameLen));
        if (entryName === targetFileName) {
          const lNameLen = view.getUint16(localOffset + 26, true);
          const lExtraLen = view.getUint16(localOffset + 28, true);
          const dStart = localOffset + 30 + lNameLen + lExtraLen;
          const entryBytes = bytes.slice(dStart, dStart + compSize);
          if (method === 0) return entryBytes;
          if (method === 8) return decompressBytes(entryBytes, 'deflate-raw');
        }
        cdPos += 46 + nameLen + extraLen + commentLen;
      }
      break;
    }
  }
  return null;
}

async function parseDocxBytes(
  bytes: Uint8Array,
): Promise<{ text: string; segments: DocumentSegment[]; headingCount: number }> {
  const xmlBytes = await readZipEntry(bytes, 'word/document.xml');
  if (!xmlBytes) {
    throw new DocumentSecurityError(
      'CORRUPT_DOCUMENT',
      'Invalid .docx archive: missing word/document.xml.',
    );
  }
  const xml = new TextDecoder('utf-8').decode(xmlBytes);
  const segments: DocumentSegment[] = [];
  let currentHeading: string | undefined;
  let headingCount = 0;

  const pRe = /<w:p\b[\s\S]*?<\/w:p>/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRe.exec(xml)) !== null) {
    const pXml = pMatch[0];
    const isHeading = /<w:pStyle\s+w:val="Heading\d*"/i.test(pXml);
    const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    const parts: string[] = [];
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(pXml)) !== null) {
      if (tMatch[1]) parts.push(unescapeXmlEntities(tMatch[1]));
    }
    const line = sanitizeExtractedText(parts.join(''));
    if (!line) continue;

    if (isHeading) {
      currentHeading = line;
      headingCount += 1;
    }

    segments.push({
      id: `seg-d${segments.length + 1}`,
      index: segments.length,
      heading: currentHeading,
      text: line,
    });
  }

  return {
    text: segments.map((s) => s.text).join('\n'),
    segments,
    headingCount,
  };
}

function parseEmlText(raw: string): {
  text: string;
  segments: DocumentSegment[];
  emailMeta: EmailMetadata;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const splitIdx = normalized.indexOf('\n\n');
  const headerBlock = splitIdx >= 0 ? normalized.slice(0, splitIdx) : normalized;
  let bodyBlock = splitIdx >= 0 ? normalized.slice(splitIdx + 2) : '';

  const unfoldedHeaders = headerBlock.replace(/\n[ \t]+/g, ' ');
  const readHeader = (name: string) => {
    const m = new RegExp(`^${name}:\\s*(.+)$`, 'im').exec(unfoldedHeaders);
    return m?.[1]?.trim();
  };

  const emailMeta: EmailMetadata = {
    from: readHeader('From'),
    to: readHeader('To'),
    subject: readHeader('Subject'),
    date: readHeader('Date'),
    messageId: readHeader('Message-ID'),
    inReplyTo: readHeader('In-Reply-To'),
  };

  const boundaryMatch = /boundary="?([^";\s]+)"?/i.exec(unfoldedHeaders);
  if (boundaryMatch?.[1]) {
    const parts = bodyBlock.split(`--${boundaryMatch[1]}`);
    const textPart = parts.find((p) => /Content-Type:\s*text\/plain/i.test(p));
    if (textPart) {
      const partSplit = textPart.indexOf('\n\n');
      bodyBlock = partSplit >= 0 ? textPart.slice(partSplit + 2).trim() : textPart.trim();
    }
  }

  const sanitizedBody = sanitizeExtractedText(bodyBlock.replace(/<[^>]+>/g, ' '));
  const segments: DocumentSegment[] = sanitizedBody
    .split(/\n{2,}/)
    .map((chunk, idx) => ({
      id: `seg-eml-${idx + 1}`,
      index: idx,
      heading: emailMeta.subject,
      text: chunk.trim(),
    }))
    .filter((s) => s.text.length > 0);

  return { text: sanitizedBody, segments, emailMeta };
}

function parseCsvText(raw: string): { text: string; segments: DocumentSegment[] } {
  const rows: string[][] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    rows.push(cols);
  }

  if (rows.length === 0) {
    throw new DocumentSecurityError('CORRUPT_DOCUMENT', 'CSV document contains no rows.');
  }

  const header = rows[0]!.map((h) => h.toLowerCase());
  const dataRows = rows.length > 1 ? rows.slice(1) : rows;
  const reqIdx = header.findIndex((h) => /req|requirement|feature|description|item/.test(h));

  const segments: DocumentSegment[] = dataRows.map((cols, idx) => {
    const primary = reqIdx >= 0 && cols[reqIdx] ? cols[reqIdx]! : cols.filter(Boolean).join(' — ');
    return {
      id: `seg-csv-${idx + 1}`,
      index: idx,
      heading: 'CSV Structured Requirement Row',
      text: sanitizeExtractedText(primary),
    };
  });

  return {
    text: segments.map((s) => s.text).join('\n'),
    segments,
  };
}

function parsePlainOrMarkdown(
  raw: string,
  isMarkdown: boolean,
): {
  text: string;
  segments: DocumentSegment[];
  headingCount: number;
} {
  const clean = sanitizeExtractedText(raw);
  const lines = clean.split('\n');
  const segments: DocumentSegment[] = [];
  let currentHeading: string | undefined;
  let headingCount = 0;
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join('\n').trim();
    if (!joined) return;
    segments.push({
      id: `seg-t-${segments.length + 1}`,
      index: segments.length,
      heading: currentHeading,
      text: joined,
    });
    buffer = [];
  };

  for (const line of lines) {
    if (isMarkdown && /^#{1,6}\s+(.+)/.test(line)) {
      flush();
      currentHeading = line.replace(/^#{1,6}\s+/, '').trim();
      headingCount += 1;
      continue;
    }
    if (!line.trim()) {
      flush();
    } else {
      buffer.push(line);
    }
  }
  flush();

  return { text: clean, segments, headingCount };
}

/**
 * Validates file signatures, size, and active/executable exclusions, then securely parses
 * PDF, DOCX, TXT, Markdown, EML, and CSV client documents with provenance segments.
 */
export async function parseUploadedDocument(
  input: {
    fileName: string;
    mimeType?: string;
    bytes: Uint8Array;
  } & ParsePdfOptions,
): Promise<ParsedDocumentOutput> {
  const sanitizedFileName = sanitizeFileName(input.fileName);
  const format = detectFormatFromExtension(sanitizedFileName);
  if (!format) {
    throw new DocumentSecurityError(
      'UNSUPPORTED_FORMAT',
      'Supported document formats are PDF, DOCX, TXT, Markdown (.md), EML, and CSV.',
    );
  }

  assertSafeSignatures(input.bytes, format);
  const fileHash = await computeSha256Hex(input.bytes);
  const mimeType =
    input.mimeType ||
    (format === 'pdf'
      ? 'application/pdf'
      : format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : format === 'eml'
          ? 'message/rfc822'
          : format === 'csv'
            ? 'text/csv'
            : format === 'markdown'
              ? 'text/markdown'
              : 'text/plain');

  if (format === 'pdf') {
    const parsed = await parsePdfBytes(input.bytes, {
      ocrProvider: input.ocrProvider,
      ocrDpi: input.ocrDpi,
      ocrTimeoutMs: input.ocrTimeoutMs,
      ocrMaxPages: input.ocrMaxPages,
      onProgress: input.onProgress,
    });
    return {
      sanitizedFileName,
      format,
      mimeType,
      sizeBytes: input.bytes.length,
      fileHash,
      extractedText: parsed.text,
      segments: parsed.segments,
      pageCount: parsed.pageCount,
      extractionMetadata: parsed.extractionMetadata,
    };
  }

  if (format === 'docx') {
    const parsed = await parseDocxBytes(input.bytes);
    return {
      sanitizedFileName,
      format,
      mimeType,
      sizeBytes: input.bytes.length,
      fileHash,
      extractedText: parsed.text,
      segments: parsed.segments,
      headingCount: parsed.headingCount,
    };
  }

  const textRaw = new TextDecoder('utf-8').decode(input.bytes);

  if (format === 'eml') {
    const parsed = parseEmlText(textRaw);
    return {
      sanitizedFileName,
      format,
      mimeType,
      sizeBytes: input.bytes.length,
      fileHash,
      extractedText: parsed.text,
      segments: parsed.segments,
      emailMeta: parsed.emailMeta,
    };
  }

  if (format === 'csv') {
    const parsed = parseCsvText(textRaw);
    return {
      sanitizedFileName,
      format,
      mimeType,
      sizeBytes: input.bytes.length,
      fileHash,
      extractedText: parsed.text,
      segments: parsed.segments,
    };
  }

  const parsed = parsePlainOrMarkdown(textRaw, format === 'markdown');
  return {
    sanitizedFileName,
    format,
    mimeType,
    sizeBytes: input.bytes.length,
    fileHash,
    extractedText: parsed.text,
    segments: parsed.segments,
    headingCount: parsed.headingCount,
  };
}
