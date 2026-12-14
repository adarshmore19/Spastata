import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import {
  MAX_OCR_PAGES,
  OCR_DEFAULT_DPI,
  OCR_DEFAULT_TIMEOUT_MS,
  OCR_MAX_DPI,
  type OcrPageResult,
  type PdfOcrProvider,
} from '../rules/ocrProvider';
import type { ServerEnv } from './_env';
import { assertSafeHttpsUrl } from './_integrations';

const execFileAsync = promisify(execFile);

const RemoteOcrResponseSchema = z.object({
  pages: z.array(
    z.object({
      pageNumber: z.number().int().positive(),
      text: z.string(),
      confidence: z.number().min(0).max(100).nullable().optional(),
      detectedOrientation: z.number().optional(),
      warnings: z.array(z.string()).optional(),
    }),
  ),
  warnings: z.array(z.string()).optional(),
});

/**
 * Reconstructs ordered line text and mean positive word confidence (0..100)
 * from Tesseract TSV output.
 */
export function parseTesseractTsv(tsv: string): { text: string; confidence: number | null } {
  const rows = tsv.split(/\r?\n/).slice(1);
  const lineBuckets = new Map<string, string[]>();
  const lineOrder: string[] = [];
  const confidences: number[] = [];

  for (const row of rows) {
    if (!row.trim()) continue;
    const cols = row.split('\t');
    if (cols.length < 12) continue;

    const level = cols[0];
    const blockNum = cols[2];
    const parNum = cols[3];
    const lineNum = cols[4];
    const confNum = Number(cols[10]);
    const wordText = (cols[11] ?? '').trim();

    if (level !== '5' || !wordText) continue;

    if (Number.isFinite(confNum) && confNum >= 0) {
      confidences.push(confNum);
    }

    const lineKey = `${blockNum}-${parNum}-${lineNum}`;
    let words = lineBuckets.get(lineKey);
    if (!words) {
      words = [];
      lineBuckets.set(lineKey, words);
      lineOrder.push(lineKey);
    }
    words.push(wordText);
  }

  const text = lineOrder
    .map((key) => (lineBuckets.get(key) ?? []).join(' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();

  const confidence =
    confidences.length > 0
      ? Number((confidences.reduce((sum, v) => sum + v, 0) / confidences.length).toFixed(1))
      : null;

  return { text, confidence };
}

export async function checkLocalTesseractBinaries(): Promise<boolean> {
  try {
    await Promise.all([
      execFileAsync('pdftoppm', ['-v'], { timeout: 2_500 }),
      execFileAsync('tesseract', ['--version'], { timeout: 2_500 }),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Server-side local OCR provider rendering ONLY requested scanned pages via Poppler `pdftoppm`
 * and recognizing text + orientation (`--psm 1`) + word confidence (`tsv`) via Tesseract 5.
 * Cleans up all temporary files strictly in `finally`.
 */
export class LocalTesseractOcrProvider implements PdfOcrProvider {
  readonly id = 'local-tesseract';
  readonly isExternalThirdParty = false;

  constructor(private readonly lang = 'eng') {}

  async extractPagesOcr(input: {
    pdfBytes: Uint8Array;
    pageNumbers: readonly number[];
    dpi: number;
    timeoutMs: number;
    signal?: AbortSignal;
  }): Promise<{ pages: OcrPageResult[]; warnings: string[] }> {
    const safeDpi = Math.min(Math.max(input.dpi || OCR_DEFAULT_DPI, 100), OCR_MAX_DPI);
    const totalTimeout = Math.max(input.timeoutMs || OCR_DEFAULT_TIMEOUT_MS, 2_000);
    const targetPages = input.pageNumbers.slice(0, MAX_OCR_PAGES);
    const warnings: string[] = [];
    const results: OcrPageResult[] = [];
    const startedAt = Date.now();

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spastata-ocr-'));
    try {
      const pdfPath = path.join(tmpDir, 'input.pdf');
      await fs.writeFile(pdfPath, input.pdfBytes, { mode: 0o600 });

      for (const pageNumber of targetPages) {
        if (input.signal?.aborted) {
          throw new Error('OCR operation aborted.');
        }

        const elapsed = Date.now() - startedAt;
        const remaining = totalTimeout - elapsed;
        if (remaining <= 500) {
          throw new Error(`OCR processing exceeded the ${totalTimeout}ms time budget.`);
        }

        const outPrefix = path.join(tmpDir, `page-${pageNumber}`);
        await execFileAsync(
          'pdftoppm',
          [
            '-png',
            '-r',
            String(safeDpi),
            '-f',
            String(pageNumber),
            '-l',
            String(pageNumber),
            pdfPath,
            outPrefix,
          ],
          { timeout: Math.min(remaining, 15_000), maxBuffer: 4 * 1024 * 1024 },
        );

        const files = await fs.readdir(tmpDir);
        const renderedImg = files
          .filter((name) => name.startsWith(`page-${pageNumber}`) && name.endsWith('.png'))
          .sort()[0];

        if (!renderedImg) {
          warnings.push(`Could not render page ${pageNumber} to PNG for OCR.`);
          results.push({ pageNumber, text: '', confidence: null });
          continue;
        }

        const imgPath = path.join(tmpDir, renderedImg);
        const remainingForOcr = Math.max(1_000, totalTimeout - (Date.now() - startedAt));

        // --psm 1 enables Automatic Page Segmentation + OSD to handle rotated scans safely
        const { stdout } = await execFileAsync(
          'tesseract',
          [imgPath, 'stdout', '--psm', '1', '-l', this.lang, 'tsv'],
          { timeout: remainingForOcr, maxBuffer: 8 * 1024 * 1024 },
        );

        const parsed = parseTesseractTsv(stdout);
        results.push({
          pageNumber,
          text: parsed.text,
          confidence: parsed.confidence,
        });

        await fs.unlink(imgPath).catch(() => undefined);
      }

      return { pages: results, warnings };
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/**
 * HTTPS OCR worker client for serverless environments (e.g. Vercel) where local binaries
 * are unavailable. Enforces SSRF HTTPS guard, server-only bearer token, and explicit opt-in.
 */
export class RemoteHttpOcrProvider implements PdfOcrProvider {
  readonly id = 'http-ocr-worker';
  readonly isExternalThirdParty = true;

  constructor(
    private readonly options: {
      workerUrl: string;
      workerToken?: string;
      fetchImpl?: typeof fetch;
    },
  ) {
    assertSafeHttpsUrl(options.workerUrl);
  }

  async extractPagesOcr(input: {
    pdfBytes: Uint8Array;
    pageNumbers: readonly number[];
    dpi: number;
    timeoutMs: number;
    signal?: AbortSignal;
  }): Promise<{ pages: OcrPageResult[]; warnings: string[] }> {
    const fetchFn = this.options.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.options.workerToken) {
        headers.Authorization = `Bearer ${this.options.workerToken}`;
      }

      const response = await fetchFn(this.options.workerUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          pdfBase64: Buffer.from(input.pdfBytes).toString('base64'),
          pageNumbers: input.pageNumbers.slice(0, MAX_OCR_PAGES),
          dpi: Math.min(input.dpi, OCR_MAX_DPI),
        }),
        signal: input.signal ?? controller.signal,
      });

      if (!response.ok) {
        throw new Error(`OCR worker responded with HTTP ${response.status}.`);
      }

      const payload = RemoteOcrResponseSchema.parse(await response.json());
      return {
        pages: payload.pages.map((p) => ({
          pageNumber: p.pageNumber,
          text: p.text,
          confidence: p.confidence ?? null,
          detectedOrientation: p.detectedOrientation,
          warnings: p.warnings,
        })),
        warnings: payload.warnings ?? [],
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export async function createServerOcrProviderFromEnv(
  env: ServerEnv,
  fetchImpl?: typeof fetch,
): Promise<PdfOcrProvider | null> {
  if (env.OCR_PROVIDER === 'disabled') {
    return null;
  }

  if (env.OCR_PROVIDER === 'http-worker') {
    if (!env.OCR_WORKER_URL || !env.OCR_ALLOW_THIRD_PARTY) {
      return null;
    }
    return new RemoteHttpOcrProvider({
      workerUrl: env.OCR_WORKER_URL,
      workerToken: env.OCR_WORKER_TOKEN,
      fetchImpl,
    });
  }

  if (env.OCR_PROVIDER === 'local-tesseract') {
    const ok = await checkLocalTesseractBinaries();
    return ok ? new LocalTesseractOcrProvider(env.OCR_LANG) : null;
  }

  // 'auto': prefer zero-egress local Poppler + Tesseract if available,
  // falling back to explicitly opted-in remote HTTPS worker cleanly.
  if (await checkLocalTesseractBinaries()) {
    return new LocalTesseractOcrProvider(env.OCR_LANG);
  }
  if (env.OCR_ALLOW_THIRD_PARTY && env.OCR_WORKER_URL) {
    return new RemoteHttpOcrProvider({
      workerUrl: env.OCR_WORKER_URL,
      workerToken: env.OCR_WORKER_TOKEN,
      fetchImpl,
    });
  }
  return null;
}
