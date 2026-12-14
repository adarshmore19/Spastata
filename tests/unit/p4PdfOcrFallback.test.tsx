import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createDocumentsHandler } from '../../api/documents';
import {
  LocalTesseractOcrProvider,
  RemoteHttpOcrProvider,
  checkLocalTesseractBinaries,
  createServerOcrProviderFromEnv,
  parseTesseractTsv,
} from '../../api/_ocrProvider';
import { getServerEnv } from '../../api/_env';
import { InMemoryWorkspaceStore } from '../../api/_workspaceStore';
import { analyzeRequest } from '../../rules/analyzer';
import { parseUploadedDocument } from '../../rules/documentParser';
import { applyOcrConfidenceSafeguards, type PdfOcrProvider } from '../../rules/ocrProvider';
import { renderLinesToPdfBytes } from '../../rules/specExporter';
import { DocumentIntelligencePanel } from '@/components/workspace/documents/DocumentIntelligencePanel';
import { createTestWorkspaceClient } from './createTestWorkspaceClient';

const execFileAsync = promisify(execFile);

/**
 * Builds a minimal multi-page PDF supporting both native text pages and image-only
 * scanned pages (containing /Subtype /Image XObject references without text operators).
 */
function buildCustomTestPdf(
  pages: ReadonlyArray<{ text?: string; imageOnly?: boolean; garbledText?: string }>,
  options: { encrypted?: boolean } = {},
): Uint8Array {
  const objects: string[] = [];
  const pageIds: number[] = [];

  // 1: Catalog, 2: Pages, 3: Helvetica Font
  let nextId = 4;

  const pageEntries = pages.map((page) => {
    const pageId = nextId++;
    pageIds.push(pageId);

    if (page.imageOnly) {
      const imgObjId = nextId++;
      const contObjId = nextId++;
      // 1x1 white raster pixel /Subtype /Image XObject + Draw command only (no text operators)
      const imgObj = `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\xff\nendstream\nendobj\n`;
      const contStream = `q 400 0 0 200 72 500 cm /Im1 Do Q`;
      const contObj = `${contObjId} 0 obj\n<< /Length ${contStream.length} >>\nstream\n${contStream}\nendstream\nendobj\n`;
      const pageObj = `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> /XObject << /Im1 ${imgObjId} 0 R >> >> /Contents ${contObjId} 0 R >>\nendobj\n`;
      return [pageObj, imgObj, contObj];
    }

    const contObjId = nextId++;
    const rawLine = page.garbledText ?? page.text ?? '';
    const escaped = rawLine.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const contStream = rawLine ? `BT /F1 11 Tf 1 0 0 1 54 760 Tm (${escaped}) Tj ET` : '';
    const contObj = `${contObjId} 0 obj\n<< /Length ${contStream.length} >>\nstream\n${contStream}\nendstream\nendobj\n`;
    const pageObj = `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contObjId} 0 R >>\nendobj\n`;
    return [pageObj, contObj];
  });

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`,
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  for (const group of pageEntries) {
    objects.push(...group);
  }

  let encryptObjNum: number | null = null;
  if (options.encrypted) {
    encryptObjNum = nextId++;
    objects.push(`${encryptObjNum} 0 obj\n<< /Filter /Standard /V 2 /R 3 /Length 128 >>\nendobj\n`);
  }

  const header = '%PDF-1.4\n';
  const body = objects.join('');
  const trailerExtra = encryptObjNum ? ` /Encrypt ${encryptObjNum} 0 R` : '';
  const trailer = `trailer\n<< /Size ${nextId} /Root 1 0 R${trailerExtra} >>\nstartxref\n0\n%%EOF\n`;
  return new TextEncoder().encode(header + body + trailer);
}

/**
 * Generates an authentic raster image-only PDF by rendering clean text PDF via pdftoppm
 * to a PGM bitmap and wrapping that raw raster bitmap inside a zero-text-operator PDF.
 */
async function createRealRasterScannedPdf(
  lines: string[],
  options: { rotateDegrees?: 90 | 180 | 270 } = {},
): Promise<Uint8Array> {
  const sourcePdf = renderLinesToPdfBytes(
    lines.map((text, idx) => ({ text, bold: idx === 0 })),
    'Scanned Test Fixture',
  );
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spastata-scan-fixture-'));
  try {
    const srcPath = path.join(tmpDir, 'src.pdf');
    const prefix = path.join(tmpDir, 'out');
    await fs.writeFile(srcPath, sourcePdf);
    await execFileAsync('pdftoppm', ['-gray', '-r', '150', '-f', '1', '-l', '1', srcPath, prefix]);
    const files = await fs.readdir(tmpDir);
    const pgmName = files.find((f) => f.endsWith('.pgm'));
    if (!pgmName) throw new Error('Expected PGM image from pdftoppm');
    const pgmBuf = await fs.readFile(path.join(tmpDir, pgmName));

    // Parse P5 binary PGM header (`P5\n<w> <h>\n<maxval>\n`)
    let headerEnd = 0;
    const tokens: string[] = [];
    let current = '';
    for (let i = 0; i < Math.min(pgmBuf.length, 128); i++) {
      const ch = String.fromCharCode(pgmBuf[i]!);
      if (/\s/.test(ch)) {
        if (current) {
          tokens.push(current);
          current = '';
          if (tokens.length === 4) {
            headerEnd = i + 1;
            break;
          }
        }
      } else if (ch === '#') {
        while (i < pgmBuf.length && pgmBuf[i] !== 10) i++;
      } else {
        current += ch;
      }
    }
    const width = Number.parseInt(tokens[1] ?? '0', 10);
    const height = Number.parseInt(tokens[2] ?? '0', 10);
    const pixels = pgmBuf.subarray(headerEnd);

    const enc = new TextEncoder();
    const rotateField = options.rotateDegrees ? ` /Rotate ${options.rotateDegrees}` : '';
    const part1 = enc.encode(
      `%PDF-1.4\n` +
        `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
        `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
        `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842]${rotateField} /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n` +
        `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${pixels.length} >>\nstream\n`,
    );
    const contStream = `q 595 0 0 842 0 0 cm /Im1 Do Q`;
    const part2 = enc.encode(
      `\nendstream\nendobj\n` +
        `5 0 obj\n<< /Length ${contStream.length} >>\nstream\n${contStream}\nendstream\nendobj\n` +
        `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
    );

    const combined = new Uint8Array(part1.length + pixels.length + part2.length);
    combined.set(part1, 0);
    combined.set(pixels, part1.length);
    combined.set(part2, part1.length + pixels.length);
    return combined;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

describe('PDF OCR Fallback, Hybrid Extraction & Security (Phase 6)', () => {
  it('1. Normal text-based multi-page PDF skips OCR completely and preserves page order', async () => {
    const normalPdf = buildCustomTestPdf([
      { text: 'Page one builds 5 website pages in React.' },
      { text: 'Page two integrates Stripe by 30 June 2027.' },
    ]);

    const spyOcr: PdfOcrProvider = {
      id: 'spy-ocr',
      isExternalThirdParty: false,
      extractPagesOcr: vi.fn(async () => ({ pages: [], warnings: [] })),
    };

    const parsed = await parseUploadedDocument({
      fileName: 'normal-brief.pdf',
      bytes: normalPdf,
      ocrProvider: spyOcr,
    });

    expect(spyOcr.extractPagesOcr).not.toHaveBeenCalled();
    expect(parsed.pageCount).toBe(2);
    expect(parsed.extractionMetadata?.method).toBe('native');
    expect(parsed.extractionMetadata?.pagesRequiringOcr).toEqual([]);
    expect(parsed.segments.map((s) => s.pageNumber)).toEqual([1, 2]);
    expect(parsed.extractedText).toContain('React');
    expect(parsed.extractedText).toContain('Stripe');
  });

  it('2 & 7. Fully scanned multi-page PDF runs OCR across scanned pages and tracks metadata', async () => {
    const scannedPdf = buildCustomTestPdf([
      { imageOnly: true },
      { imageOnly: true },
      { imageOnly: true },
    ]);

    const mockOcr: PdfOcrProvider = {
      id: 'mock-ocr',
      isExternalThirdParty: false,
      extractPagesOcr: vi.fn(async ({ pageNumbers }) => ({
        pages: pageNumbers.map((pageNumber: number) => ({
          pageNumber,
          text:
            pageNumber === 1
              ? 'Build a 6 page website with Next.js.'
              : pageNumber === 2
                ? 'Target launch date 15 August 2027.'
                : 'Our team will provide all website content.',
          confidence: 91,
        })),
        warnings: [],
      })),
    };

    const parsed = await parseUploadedDocument({
      fileName: 'full-scan.pdf',
      bytes: scannedPdf,
      ocrProvider: mockOcr,
    });

    expect(mockOcr.extractPagesOcr).toHaveBeenCalledTimes(1);
    expect(parsed.pageCount).toBe(3);
    expect(parsed.extractionMetadata?.method).toBe('ocr');
    expect(parsed.extractionMetadata?.pagesRequiringOcr).toEqual([1, 2, 3]);
    expect(parsed.extractionMetadata?.ocrConfidence).toBe(91);
    expect(parsed.extractionMetadata?.sufficientForAnalysis).toBe(true);
    expect(parsed.segments.map((s) => s.pageNumber)).toEqual([1, 2, 3]);
    expect(parsed.segments.every((s) => s.extractionSource === 'ocr')).toBe(true);
  });

  it('3 & 4. Mixed PDF with selective low-text pages OCRs ONLY deficient pages without duplicating native text', async () => {
    const mixedPdf = buildCustomTestPdf([
      { text: 'Build 5 pages using React and TypeScript.' },
      { imageOnly: true },
      { text: '1' }, // Watermark/page number only -> insufficient text density -> needs OCR
      { text: 'Deadline is 20 September 2027 with two user roles.' },
    ]);

    const seenPages: number[][] = [];
    const selectiveOcr: PdfOcrProvider = {
      id: 'mock-selective',
      isExternalThirdParty: false,
      extractPagesOcr: vi.fn(async ({ pageNumbers }) => {
        seenPages.push([...pageNumbers]);
        return {
          pages: [
            { pageNumber: 2, text: 'Client will provide brand copy.', confidence: 88 },
            { pageNumber: 3, text: 'Budget cap is USD 4,500.', confidence: 86 },
          ],
          warnings: [],
        };
      }),
    };

    const parsed = await parseUploadedDocument({
      fileName: 'mixed-proposal.pdf',
      bytes: mixedPdf,
      ocrProvider: selectiveOcr,
    });

    // Only pages 2 and 3 lacked usable text; pages 1 and 4 stayed native
    expect(seenPages).toEqual([[2, 3]]);
    expect(parsed.extractionMetadata?.method).toBe('hybrid');
    expect(parsed.extractionMetadata?.pagesRequiringOcr).toEqual([2, 3]);
    expect(parsed.segments.map((s) => [s.pageNumber, s.extractionSource])).toEqual([
      [1, 'native'],
      [2, 'ocr'],
      [3, 'ocr'],
      [4, 'native'],
    ]);
    expect(parsed.extractedText.match(/React and TypeScript/g)).toHaveLength(1);
  });

  it('5 & 12. Low-confidence or noisy OCR output is warned and demoted from Confirmed to Unclear/unverified', async () => {
    const noisyScan = buildCustomTestPdf([{ imageOnly: true }]);

    const lowConfProvider: PdfOcrProvider = {
      id: 'noisy-ocr',
      isExternalThirdParty: false,
      extractPagesOcr: async () => ({
        pages: [{ pageNumber: 1, text: 'Build 9 pages in React', confidence: 42 }],
        warnings: [],
      }),
    };

    const parsed = await parseUploadedDocument({
      fileName: 'blurry-scan.pdf',
      bytes: noisyScan,
      ocrProvider: lowConfProvider,
    });

    expect(parsed.extractionMetadata?.lowConfidencePages).toEqual([1]);
    expect(parsed.extractionMetadata?.warnings.some((w) => /low ocr confidence/i.test(w))).toBe(
      true,
    );

    const rawAnalysis = analyzeRequest(parsed.extractedText, 'website');
    const safeguarded = applyOcrConfidenceSafeguards(
      rawAnalysis,
      parsed.segments,
      parsed.extractionMetadata,
    );

    // Must NEVER leave low-confidence OCR extraction as Confirmed verified fact
    expect(safeguarded.requirements.some((r) => r.classification === 'Confirmed')).toBe(false);
    expect(safeguarded.requirements.some((r) => r.classification === 'Unclear')).toBe(true);
    expect(safeguarded.requirements.every((r) => r.verificationStatus === 'unverified')).toBe(true);

    // Empty OCR output must fail explicitly instead of claiming success
    const emptyOcrProvider: PdfOcrProvider = {
      id: 'empty-ocr',
      isExternalThirdParty: false,
      extractPagesOcr: async () => ({
        pages: [{ pageNumber: 1, text: '   ', confidence: 0 }],
        warnings: [],
      }),
    };
    await expect(
      parseUploadedDocument({
        fileName: 'blank-scan.pdf',
        bytes: noisyScan,
        ocrProvider: emptyOcrProvider,
      }),
    ).rejects.toThrow(/Could not recover readable text/i);
  });

  it('8, 9, 10 & 11. Rejects corrupted, password-protected, empty, and OCR-timeout PDFs cleanly', async () => {
    // 8. Corrupted PDF structure
    await expect(
      parseUploadedDocument({
        fileName: 'corrupt.pdf',
        bytes: new TextEncoder().encode('%PDF-1.4\n<<<not a valid pdf object tree>>>'),
      }),
    ).rejects.toThrow(/Corrupted or invalid PDF/i);

    // 9. Password-protected PDF (/Encrypt dictionary)
    const encryptedPdf = buildCustomTestPdf([{ text: 'Locked content' }], { encrypted: true });
    await expect(
      parseUploadedDocument({
        fileName: 'locked.pdf',
        bytes: encryptedPdf,
      }),
    ).rejects.toThrow(/Password-protected or encrypted PDF/i);

    // 10. Empty file and zero-page PDF
    await expect(
      parseUploadedDocument({
        fileName: 'zero-bytes.pdf',
        bytes: new Uint8Array(0),
      }),
    ).rejects.toThrow(/empty/i);

    const zeroPagesPdf = new TextEncoder().encode(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n',
    );
    await expect(
      parseUploadedDocument({
        fileName: 'zero-pages.pdf',
        bytes: zeroPagesPdf,
      }),
    ).rejects.toThrow(/Empty PDF document/i);

    // 11. OCR timeout / provider failure (full fail when all pages need OCR vs partial warning when mixed)
    const scanOnly = buildCustomTestPdf([{ imageOnly: true }]);
    const timeoutProvider: PdfOcrProvider = {
      id: 'timeout-ocr',
      isExternalThirdParty: false,
      extractPagesOcr: async () => {
        throw new Error('OCR worker timed out after 25000ms.');
      },
    };
    await expect(
      parseUploadedDocument({
        fileName: 'timeout-scan.pdf',
        bytes: scanOnly,
        ocrProvider: timeoutProvider,
      }),
    ).rejects.toThrow(/timed out/i);

    const mixedWithTimeout = buildCustomTestPdf([
      { text: 'Build 5 pages in React.' },
      { imageOnly: true },
    ]);
    const partial = await parseUploadedDocument({
      fileName: 'mixed-timeout.pdf',
      bytes: mixedWithTimeout,
      ocrProvider: timeoutProvider,
    });
    expect(partial.extractionMetadata?.method).toBe('native');
    expect(partial.extractionMetadata?.warnings.some((w) => /timed out/i.test(w))).toBe(true);
    expect(partial.extractedText).toContain('Build 5 pages in React.');
  });

  it('6 & Integration: Real LocalTesseractOcrProvider recovers upright + rotated scanned PDFs into Spastata pipeline', async () => {
    const hasTesseract = await checkLocalTesseractBinaries();
    expect(hasTesseract).toBe(true);

    const localOcr = new LocalTesseractOcrProvider('eng');

    // Real upright raster-only PDF (ZERO PDF text operators)
    const uprightScan = await createRealRasterScannedPdf([
      'Spastata Scanned Request',
      'Build 5 pages using React and Stripe.',
    ]);
    const parsedUpright = await parseUploadedDocument({
      fileName: 'real-scan.pdf',
      bytes: uprightScan,
      ocrProvider: localOcr,
    });
    expect(parsedUpright.extractionMetadata?.method).toBe('ocr');
    expect(parsedUpright.extractedText).toMatch(/React/i);
    expect(parsedUpright.extractedText).toMatch(/5\s+pages/i);

    // Feed real OCR text into Spastata analysis pipeline via /api/documents ephemeral endpoint
    const handler = createDocumentsHandler({ ocrProvider: localOcr });
    let status = 0;
    let body: Record<string, unknown> = {};
    const mockRes = {
      setHeader: () => mockRes,
      status: (c: number) => {
        status = c;
        return mockRes;
      },
      json: (payload: unknown) => {
        body = payload as Record<string, unknown>;
        return mockRes;
      },
      end: () => mockRes,
    };

    await handler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '127.0.0.1' },
        query: {},
        body: {
          mode: 'ephemeral_pdf_ingest',
          projectType: 'website',
          fileName: 'real-scan.pdf',
          contentBase64: Buffer.from(uprightScan).toString('base64'),
        },
      } as never,
      mockRes as never,
    );

    expect(status).toBe(200);
    expect(body.ephemeral).toBe(true);
    const analysisSummary = body.analysisSummary as {
      requirements: Array<{ sourceQuote: string }>;
    };
    expect(analysisSummary.requirements.some((r) => /React/i.test(r.sourceQuote ?? ''))).toBe(true);

    // Rotated scanned page (/Rotate 90) handled via Tesseract --psm 1 OSD
    const rotatedScan = await createRealRasterScannedPdf(
      ['Project Scope Update', 'Build 8 pages with PostgreSQL.'],
      { rotateDegrees: 90 },
    );
    const parsedRotated = await parseUploadedDocument({
      fileName: 'rotated-scan.pdf',
      bytes: rotatedScan,
      ocrProvider: localOcr,
    });
    expect(parsedRotated.extractionMetadata?.method).toBe('ocr');
    expect(parsedRotated.segments[0]?.text.length).toBeGreaterThan(10);
  }, 25_000);

  it('Enforces remote OCR HTTPS/opt-in security and TSV parsing, preserves DOCX/TXT/MD, and drives UI status states', async () => {
    // Reject HTTP non-TLS worker URL (SSRF / cleartext guard)
    expect(() => new RemoteHttpOcrProvider({ workerUrl: 'http://localhost:8080/ocr' })).toThrow();

    // Respect disabled & opt-out third-party defaults
    const disabledEnv = getServerEnv({
      OCR_PROVIDER: 'http-worker',
      OCR_ALLOW_THIRD_PARTY: 'false',
    });
    expect(await createServerOcrProviderFromEnv(disabledEnv)).toBeNull();

    // TSV line reconstruction & confidence averaging
    const sampleTsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '5\t1\t1\t1\t1\t1\t10\t10\t20\t10\t95\tBuild',
      '5\t1\t1\t1\t1\t2\t35\t10\t20\t10\t85\tReact',
    ].join('\n');
    expect(parseTesseractTsv(sampleTsv)).toEqual({ text: 'Build React', confidence: 90 });

    // DOCX/TXT/MD remain untouched
    const mdOut = await parseUploadedDocument({
      fileName: 'brief.md',
      bytes: new TextEncoder().encode('# Scope\nUse Next.js and PostgreSQL.'),
    });
    expect(mdOut.format).toBe('markdown');
    expect(mdOut.extractedText).toContain('Next.js');

    // UI DocumentIntelligencePanel integration with scanned PDF + live status & OCR metadata
    const store = new InMemoryWorkspaceStore();
    const client = createTestWorkspaceClient(
      store,
      { id: 'u1', email: 'u1@test.local', displayName: 'Tester' },
      {
        ocrProvider: {
          id: 'ui-mock-ocr',
          isExternalThirdParty: false,
          extractPagesOcr: async () => ({
            pages: [{ pageNumber: 1, text: 'Build 6 pages in Next.js.', confidence: 93 }],
            warnings: [],
          }),
        },
      },
    );
    const adopted = vi.fn();
    render(
      <DocumentIntelligencePanel
        mode="ephemeral"
        projectType="website"
        workspaceClient={client}
        onAdoptExtractedRequest={adopted}
        onNotify={vi.fn()}
      />,
    );

    const scanPdf = new Uint8Array(buildCustomTestPdf([{ imageOnly: true }]));
    const file = new File([scanPdf], 'scanned-brief.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => scanPdf.buffer,
    });

    const input = screen.getByLabelText('Upload client document');
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() =>
      expect(screen.getByTestId('pdf-extraction-status')).toHaveTextContent(/ocr completed/i),
    );
    expect(screen.getByTestId('pdf-extraction-metadata')).toHaveTextContent('OCR extracted');
    expect(screen.getByTestId('pdf-extraction-metadata')).toHaveTextContent('93%');
    expect(adopted).toHaveBeenCalledWith(
      expect.stringContaining('Build 6 pages in Next.js.'),
      expect.anything(),
    );
  });

  it('13. handles malformed FlateDecode PDF streams (Z_DATA_ERROR) without leaking unhandled rejections', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const malformedFlatePdf = new TextEncoder().encode(
        [
          '%PDF-1.4',
          '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
          '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj',
          '3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj',
          '4 0 obj\n<< /Filter /FlateDecode /Length 6 >>\nstream\nBADHDR\nendstream\nendobj',
          'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n0\n%%EOF\n',
        ].join('\n'),
      );

      await expect(
        parseUploadedDocument({
          fileName: 'malformed-flate.pdf',
          bytes: malformedFlatePdf,
          ocrProvider: {
            id: 'fallback-ocr',
            isExternalThirdParty: false,
            extractPagesOcr: async () => ({
              pages: [
                { pageNumber: 1, text: 'Recovered via OCR after Flate failure.', confidence: 88 },
              ],
              warnings: [],
            }),
          },
        }),
      ).resolves.toMatchObject({
        extractedText: expect.stringContaining('Recovered via OCR'),
      });

      await new Promise((r) => setTimeout(r, 25));
      expect(unhandled).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
