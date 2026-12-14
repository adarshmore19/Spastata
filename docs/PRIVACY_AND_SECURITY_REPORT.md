# Spastata Privacy & Security Report (Round 3)

## 1. Data Collected

- **Anonymous / Stateless Mode (Mode A):** Requests pasted or ephemerally parsed in the browser are processed transiently without requiring registration or creating persistent database rows.
- **Authenticated Workspace Mode (Mode B):** Account email, display name, projects, saved analyses, immutable brief versions, scope baselines, scope proposals, specifications, parsed document summaries, external issue links, notifications, and owner-reviewed audit events.

## 2. Data Processed

- Client request text, uploaded `.pdf` / `.docx` / `.eml` / `.csv` / `.md` / `.txt` text, clarification questions, client replies, and generated specification artifacts are validated with Zod schemas and processed through the deterministic `rules/` analyzer (plus optional server-side LLM extraction when configured).

## 3. Anonymous-Mode Behaviour

- By default (`useSpastataWorkspace`), analyses exist in browser React state and tab-scoped `sessionStorage`. No Spastata database writes, analytics tracking, or user profiles are created for anonymous users.
- Ephemeral Document Intelligence (`mode="ephemeral"`) parses uploaded files in memory cleanly without posting them to persistent database storage.

## 4. Persistent-Workspace Behaviour (Mode B)

- Authenticated users explicitly invoke `Save to project` or workspace panels to store data in PostgreSQL (Supabase) via authenticated serverless routes in `api/`.
- P1–P6 workspace versions (`brief_versions`) remain immutable and append-only on the server, separated from anonymous browser-session versioning.

## 5. Browser-Session History (`sessionStorage` Only)

- Multi-round brief history (`v1 -> v2 -> v3 -> v4...`) in Anonymous Mode A is stored solely under `window.sessionStorage` key `spastata.session.brief_history.v1`.
- **Never used for brief history:** `localStorage`, `IndexedDB`, cookies, Supabase tables, or telemetry logs.
- Refreshing the browser tab restores session history cleanly; closing the tab/session or clicking **"Clear session history"** clears it from `sessionStorage`.
- **Limitation:** Browser extensions or same-origin XSS scripts executing inside the tab could still read `sessionStorage`.

## 6. URL Fragment (`#`) Answer-Sheet Design

- Clarification question payloads (`/answer#<base64url>`) are serialized into the URL **fragment identifier** (`#...`) strictly client-side (`src/lib/answerSheet.ts`).
- HTTP clients and browsers **do not transmit URL fragments (`#...`) in ordinary HTTP GET requests, server access logs, or Referer headers**.
- Payload parsing validates maximum fragment length (`16,384` chars), UTF-8 Base64URL encoding, JSON syntax, and strict `AnswerSheetPayloadSchema` Zod validation, stripping control characters.
- **Explicit Realistic Limitations (Not Absolute Privacy):** Even though `#` fragments are absent from standard HTTP server requests, the encoded questions inside a copied `/answer#<payload>` URL **remain visible** in:
  - Copied URL strings shared via email, SMS, or messaging apps
  - Browser navigation history on the client or freelancer device
  - OS clipboard managers or screenshots
  - Same-origin client-side JavaScript running inside the page

## 7. AI Provider Data Handling

- Server-side provider configuration (`AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`) never enters client bundles (`VITE_` prefixes are forbidden for secrets).
- Submitted request text sent to a configured external provider (e.g., Google Gemini or OpenAI-compatible API) is subject to that provider's data-handling and retention policies; anonymous mode cannot override third-party API retention when AI extraction is enabled. Users needing strict local processing can run **Demo / Rules-only mode** with zero outbound AI calls.
- Client requests are treated as untrusted data inside extraction prompts to resist prompt-injection attempts, and all AI proposals require deterministic quote verification.

## 8. Uploaded Document & PDF OCR Handling

- `rules/documentParser.ts` restricts files to <= 10 MB and allowed extensions/MIME types (`.pdf`, `.docx`, `.eml`, `.csv`, `.md`, `.txt`), blocks executables/scripts (`.exe`, `.sh`, `.html`, `.svg`, PE/ELF signatures), checks `%PDF-` / `PK` magic bytes, rejects encrypted (`/Encrypt`) PDFs, caps PDF pages at 50 and decompressed stream expansion at 15 MB (anti-decompression-bomb), strips null bytes and unsafe control characters, and sanitizes filenames.
- Scanned or low-text PDF pages trigger selective page-only OCR fallback via `api/_ocrProvider.ts`:
  - **Local mode (`local-tesseract`):** Keeps PDFs strictly on-host, runs `pdftoppm` and `tesseract` via `execFile` in an isolated temporary directory (`0o700`), and deletes all temporary PDFs/images inside `finally`.
  - **External OCR worker (`http-worker`):** Disabled by default (`OCR_ALLOW_THIRD_PARTY=false`); requires explicit operator opt-in and an HTTPS URL verified against SSRF ranges (`assertSafeHttpsUrl`), keeping `OCR_WORKER_TOKEN` server-side.
  - **Anonymous Mode A (`ephemeral_pdf_ingest`):** Returns extracted text and analysis with `Cache-Control: no-store` and creates zero database rows. Low-confidence OCR pages (`< 65%`) are automatically demoted to `Unclear / unverified`.

## 9. Share-Link Security

- Persistent project share links (`api/share.ts` & `api/portal.ts`) use cryptographic random tokens with server-side SHA-256 token hashes (`token_hash`), optional expirations, manual revocation, IP/token rate limiting (`PORTAL_RATE_LIMIT_RPM`), `Cache-Control: no-store`, and strict projection hiding internal notes, prompts, and credentials.

## 10. Authentication

- Powered by Supabase Email/Password authentication (`signUp`, `signIn`, email verification, password recovery, account deletion).
- **Google OAuth has been completely removed** from frontend components, hooks, backend identity helpers, SQL triggers, tests, and documentation.
- Logout wipes authenticated client state (`projects`, `notifications`, `recentEvents`, `openProjectId`).

## 11. Database Access Controls

- **PostgreSQL Tables (`0001`–`0008`):** Enable Row Level Security (RLS) scoped to project ownership/membership (`auth.uid()`), plus strict `is_demo` separation (`0008_demo_isolation.sql`) isolating demo identities and demo records from production workspaces.
- **Public Demo Security Controls:** Public demo sessions use signed ephemeral HMAC tokens (`demo.*`), isolated per-visitor in-memory sandboxes (`api/_demoStore.ts`), `sessionStorage` only in the browser, and server-side `403 DEMO_RESTRICTED` enforcement blocking profile/credential updates, account/project/analysis deletions, and external integrations. See [DEMO_ARCHITECTURE.md](DEMO_ARCHITECTURE.md).
- Sensitive column access is restricted (`REVOKE SELECT (token_ciphertext) ON public.project_integrations FROM authenticated, anon`).

## 12. External Integrations

- GitHub, Jira, Linear, and Slack credentials in persistent workspaces (`api/_integrations.ts`) are encrypted server-side via AES-256-GCM (`INTEGRATION_ENCRYPTION_KEY`), protected by HTTPS-only SSRF URL guards (`assertSafeHttpsUrl`), HMAC-SHA256 webhook verification (`verifyWebhookHmacSha256`), duplicate issue constraints, and server-side rejection of unapproved user stories.

## 13. Logging and Analytics

- Structured operational logs in `api/` record non-sensitive telemetry (e.g., event type, review level, timing, opaque `ERR-...` codes). Raw client project requests, integration secrets, and raw brief contents are never logged by application code.
- Response security headers configured in `vercel.json`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

## 14. Data Deletion

- **Mode A:** Closing the browser tab clears `sessionStorage` and React memory immediately; users can also trigger **"Clear / Reset"** or **"Clear session history"**.
- **Mode B:** Users can delete individual projects (`api/projects.ts`) or delete their full workspace account (`AccountSettingsPanel` -> `api/auth.ts`).

## 15. Known Security & Privacy Limitations

- URL `#fragment` payloads remain exposed in browser history, chat logs where links are pasted, screenshots, and clipboard history.
- Production serverless distributed rate limiting defaults to per-instance memory fallback unless `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are provisioned.
- Encrypted integration secrets and DB admin routes require configuring `INTEGRATION_ENCRYPTION_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel environment settings before live Mode B use.
- If a third-party AI provider is active, submitted request text leaves the browser to the `/api/analyze` serverless function and onward to that AI vendor.
