# Spastata PDF Hybrid Extraction & OCR Fallback Architecture

## 1. Overview

Spastata ingests PDFs through a hybrid page-level extraction pipeline ([rules/documentParser.ts](file:///home/adarsh/Documents/Spastata/rules/documentParser.ts), [rules/ocrProvider.ts](file:///home/adarsh/Documents/Spastata/rules/ocrProvider.ts)) designed to handle native digital PDFs, mixed digital + scanned PDFs, and fully scanned image-only PDFs without ever inventing requirements or re-OCRing pages that already contain readable native text.

```
Uploaded PDF (<= 10 MB, %PDF- header verified)
       │
       ▼
Structure & Security Check
├─ /Encrypt or /Filter /Standard? ──► Reject (PASSWORD_PROTECTED)
├─ Page count > 50 or broken tree? ─► Reject (PAGE_LIMIT_EXCEEDED / CORRUPT_DOCUMENT)
└─ Decompressed stream > 15 MB?  ───► Reject (anti-decompression-bomb)
       │
       ▼
Per-Page Native Extraction & Quality Evaluation (`evaluateExtractedPageQuality`)
├─ Pages passing (alnum >= 8, words >= 2, printable >= 72%) ──► Keep native text verbatim
└─ Pages failing (empty, /Subtype /Image, watermark-only, garbled) ──► `pagesRequiringOcr`
       │
       ├── If `pagesRequiringOcr` is empty ──────────────────────────► Return `method: 'native'`
       └── If `pagesRequiringOcr` is non-empty:
             │
             ├── Anonymous Mode A ─► Stateless `POST /api/documents` (`mode: 'ephemeral_pdf_ingest'`, no-store, 0 DB writes)
             └── Workspace Mode B ──► Authenticated `POST /api/documents` (`ctx.store.uploadDocument`)
                   │
                   ▼
             Server `PdfOcrProvider` (`api/_ocrProvider.ts`)
             ├─ Local: `LocalTesseractOcrProvider` (`pdftoppm` + `tesseract --psm 1 tsv` ONLY on `pagesRequiringOcr`)
             └─ Vercel Remote: `RemoteHttpOcrProvider` (HTTPS SSRF-guarded worker, opt-in via `OCR_ALLOW_THIRD_PARTY=true`)
                   │
                   ▼
             Ordered Merge (Page 1..N) + Safeguards (`applyOcrConfidenceSafeguards`)
             ├─ Preserves Page numbers, `extractionSource: 'native' | 'ocr'`, & per-page OCR confidence
             ├─ Pages with OCR confidence < 65% are demoted to `Unclear / unverified` for human review
             └─ Zero usable text recovered -> Explicit `OCR_FAILED` listing failing pages
```

## 2. Provider Abstraction & Deployment Constraints

### Local Development / Linux / Docker (`LocalTesseractOcrProvider`)

Requires Poppler and Tesseract OCR installed on the host:

```bash
# Ubuntu / Debian / Arch
sudo apt-get install poppler-utils tesseract-ocr tesseract-ocr-eng
# macOS
brew install poppler tesseract
```

- Uses `execFile` directly (zero shell interpolation) on isolated `fs.mkdtemp(..., 0o700)` directories.
- Renders **only** pages listed in `pagesRequiringOcr` at `OCR_DPI` (default `200`, max `300`).
- Runs `tesseract <imgPath> stdout --psm 1 -l <OCR_LANG> tsv` so Automatic Page Segmentation + Orientation/Script Detection (`--psm 1`) handles rotated scans and TSV outputs real per-word confidence (`0..100`).
- Deletes temporary PDFs and rendered PNGs strictly inside `finally`.

### Production Vercel Deployment (`RemoteHttpOcrProvider`)

Standard Vercel Node.js serverless functions do **not** include native `pdftoppm` or `tesseract` binaries.

- If `OCR_PROVIDER=auto` and no local binaries exist (and `OCR_ALLOW_THIRD_PARTY` is `false`), native PDFs succeed while image-only PDFs return a clear `OCR_FAILED` guidance message explaining which pages require OCR.
- To enable OCR in production on Vercel:
  1. Deploy a lightweight external container running `pdftoppm` + `tesseract` exposing `POST /ocr` accepting `{ pdfBase64, pageNumbers, dpi }` and returning `{ pages: [{ pageNumber, text, confidence, warnings }], warnings }`.
  2. Set server-side Vercel environment variables:
     - `OCR_PROVIDER=http-worker`
     - `OCR_ALLOW_THIRD_PARTY=true`
     - `OCR_WORKER_URL=https://<your-ocr-worker-domain>/ocr` (HTTPS required; private/localhost SSRF targets blocked)
     - `OCR_WORKER_TOKEN=<secret>`

## 3. Environment Variables Reference

| Variable                | Default   | Scope  | Purpose                                                                       |
| :---------------------- | :-------- | :----- | :---------------------------------------------------------------------------- |
| `OCR_PROVIDER`          | `auto`    | Server | `auto`, `local-tesseract`, `http-worker`, or `disabled`                       |
| `OCR_ALLOW_THIRD_PARTY` | `false`   | Server | Explicit privacy opt-in before transmitting PDFs to external `OCR_WORKER_URL` |
| `OCR_WORKER_URL`        | _(unset)_ | Server | HTTPS endpoint for external OCR worker                                        |
| `OCR_WORKER_TOKEN`      | _(unset)_ | Server | Bearer token sent server-to-server to OCR worker                              |
| `OCR_DPI`               | `200`     | Server | Raster rendering DPI (`100`–`300`)                                            |
| `OCR_TIMEOUT_MS`        | `25000`   | Server | Overall OCR processing timeout (`2000`–`60000` ms)                            |
| `OCR_MAX_PAGES`         | `20`      | Server | Max scanned pages processed per upload (`1`–`50`)                             |
| `OCR_LANG`              | `eng`     | Server | Tesseract language pack (`tesseract --list-langs`)                            |

## 4. Security, Quality & Supported Limitations

- **Upload Limits:** Max file size `10 MB`; max PDF pages `50`; max OCR batch `20` pages; max inflated stream budget `15 MB` (decompression-bomb guard).
- **No Unverified OCR Promotion:** Requirements anchored in OCR pages below `65%` confidence are demoted from `Confirmed` to `Unclear / unverified`.
- **Supported Limitations:** Encrypted / password-protected PDFs (`/Encrypt`) are rejected rather than cracked; severely illegible or handwritten scans yielding `< 8` meaningful alphanumeric characters per page fail cleanly with exact page numbers rather than fabricating text.
