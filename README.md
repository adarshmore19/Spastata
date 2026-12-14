# Spastata

> Turn a vague project request into a clear, editable brief, without inventing a single detail.

**Team Spastata** | CodeAstra, Round 1: The Plan | Team lead: Adarsh More

---

## The Problem

Freelancers and small teams get project requests over chat and email, and those requests are usually incomplete. Take _"Build a modern website quickly."_ How many pages? Which features? Who supplies the content? What does "quickly" mean? What counts as done?

When the builder guesses, client and builder end up expecting different results. The gap shows up late, when it's expensive to fix and the relationship is already strained.

Spastata runs on one rule: nothing appears as fact unless the client's own words support it. A tool that fills gaps with plausible content causes the exact harm it's meant to prevent. So we treat this as a trust problem, and the text generation comes second.

## What Spastata Does

The user pastes one request and gets back one reviewed, editable brief. It contains:

- Every point labelled **Confirmed**, **Unclear** or **Missing**. Confirmed and Unclear items quote the client's exact words.
- Flags on vague terms ("modern", "simple", "ASAP") and on key undecided matters: pages, content owner, deadline, definition of done.
- A brief and deliverables checklist built **only** from Confirmed details. Everything else reads "To be confirmed."
- A short, prioritized list of client questions, ready to copy and send.
- Full editing and copying of the result. No integrations.

| Label         | Meaning                                                                      | Rule the system enforces                                                   |
| ------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Confirmed** | The client stated it clearly (e.g. "5 pages", "deadline 30 June")            | Must carry a quoted phrase that appears word for word in the original text |
| **Unclear**   | Stated, but ambiguous (e.g. "modern", "ASAP", "simple")                      | Must quote the phrase and say why it is ambiguous                          |
| **Missing**   | An important decision the request doesn't settle (e.g. who supplies content) | No quote; shown as "To be confirmed"; generates a client question          |

## System Architecture

### High-level view

```mermaid
flowchart TD
    U([User: freelancer / small team]) --> UI

    subgraph Client["Frontend: React + TypeScript + Vite + Tailwind"]
        UI[Request input panel<br/>validation, char limit, privacy note]
        SBS[Side-by-side review<br/>original text + labelled items]
        ED[Editable brief, checklist<br/>and client questions]
        EXP[Copy / export<br/>plain text or Markdown]
        UI --> SBS --> ED --> EXP
    end

    UI -- "POST /api/analyze<br/>(request text)" --> API

    subgraph Server["Backend: Node.js serverless API route (stateless)"]
        API[API handler<br/>length limit, rate limiting, escaping]
        RULES[Rules layer<br/>vague-term lexicon, date + number regex,<br/>per-project-type checklists]
        LLM[AI extraction<br/>structured JSON only]
        ZOD{Zod schema<br/>valid?}
        QV{Quote verifier<br/>verbatim substring?}
        MERGE[Merge + dedupe items]
        FB[Rules-only fallback]
        API --> RULES
        API --> LLM
        LLM --> ZOD
        ZOD -- "yes" --> QV
        ZOD -- "no: retry once" --> LLM
        ZOD -- "no again" --> FB
        QV -- "pass" --> MERGE
        QV -- "fail: demote to Unclear or drop" --> MERGE
        RULES --> MERGE
        FB --> MERGE
    end

    LLM <-. "API call (API key stays server-side)" .-> EXT[(LLM provider API)]
    MERGE -- "verified items JSON" --> SBS
```

### Request flow

```mermaid
sequenceDiagram
    actor User
    participant UI as React UI
    participant API as Node API route
    participant Rules as Rules layer
    participant LLM as LLM API
    participant Ver as Quote verifier

    User->>UI: Paste request, press Review
    UI->>API: POST /api/analyze {text}
    par Deterministic scan
        API->>Rules: Flag vague terms, dates, numbers
        Rules-->>API: Rule-based items
    and AI extraction
        API->>LLM: Prompt for {category, label, quote, reason} JSON
        LLM-->>API: Structured items
    end
    API->>API: Validate output with Zod (retry once, else fallback)
    API->>Ver: Check each quote is a substring of the original
    Ver-->>API: Confirmed items kept, failures demoted or removed
    API->>API: Merge with project-type checklist to find Missing items
    API-->>UI: Verified items (nothing stored)
    UI-->>User: Side-by-side review with highlighted quotes
    User->>UI: Edit labels and wording, resolve items
    UI-->>User: Live brief, checklist and prioritized questions
    User->>UI: Copy as text or Markdown
```

### Components

| Layer       | Choice                                                    | Why                                                                                                                                        |
| ----------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Frontend    | React + TypeScript + Vite; Tailwind CSS                   | Quick to build. Strong typing keeps the item schema consistent between server and UI, and components suit live-editable panels.            |
| Backend     | Node.js serverless API route                              | One language end to end. Stateless, so user requests are never stored.                                                                     |
| AI model    | Large language model via API, structured JSON output only | Natural-language requests vary too much for rules alone, and structured output makes results checkable.                                    |
| Validation  | Zod schemas                                               | Rejects malformed model output before it reaches the UI.                                                                                   |
| Rules layer | Deterministic TypeScript modules                          | Vague-word lexicon, date and number regex, per-project-type checklists. Predictable, testable, works offline, and double-checks the model. |
| Testing     | Vitest + a 25 to 30 request test set                      | Measures label accuracy and quote validity as prompts change.                                                                              |
| Hosting     | Vercel (or Netlify); public GitHub repo                   | Free deployment and a public link.                                                                                                         |

### How we stop silent invention

Language models want to be helpful, so they fill gaps. That's the failure this product has to avoid. Spastata treats the model as an **untrusted proposer**:

1. **Constrained output.** The model can only return items shaped like `{category, label, quote, reason}`. It never writes the brief.
2. **Quote verification.** Code checks that each quote is a verbatim substring of the original text, after whitespace normalization. A Confirmed item without a valid quote is demoted or dropped automatically.
3. **Template-built brief.** Code generates the brief and checklist from verified Confirmed items only. Any field without a confirmed source prints "To be confirmed."
4. **Missing items from checklists.** Missing decisions come from per-project-type checklists (website, app, design, content, other), refined by the model. That keeps the list consistent and easy to explain.
5. **Graceful degradation.** If the API fails or returns invalid output twice, the rules layer still flags vague terms, dates and standard missing decisions. The user is told the review is basic.

## Features

**Implemented**

1. Request input with character limits, project-type selector (`website`, `app`, `design`, `content`, `other`), sample scenarios, and explicit deterministic offline Demo mode
2. Deterministic rules engine (`rules/`) for vague-term detection (33 canonical terms across 6 categories), explicit extraction (quantities, dates, currencies, durations, technologies), and project-type checklists
3. Untrusted AI extraction integration (`src/services/ai/` + `src/services/analysis/`) supporting Google Gemini (`gemini-3.5-flash-lite`) and OpenAI-compatible providers with 1-retry schema repair and automatic `rules_only` fallback
4. **I1: Quote-verification guard** — exact, whitespace/Unicode-punctuation normalized, and case-insensitive bounded substring verification (`rules/quoteVerifier.ts`) with visible `Verified quote` indicators and side-by-side quote highlighting
5. Interactive brief editor (`BriefEditor`), deliverables checklist (`DeliverablesChecklist`), prioritized client questions (`ClientQuestions`), and copy/export as plain text, Markdown, `.md` download, and print view
6. **I2: Client reply merge & contradiction approval** — paste follow-up client replies in `05 · Client Reply` (`rules/replyMerge.ts` + `ClientReplyMerge.tsx`) to review proposed requirements, detect contradictions (`5 pages` → `8 pages`) side-by-side against original evidence, and apply updates only on explicit user approval
7. **I3: Reliability & accessibility** — keyboard-navigable `tablist` views, explicit form labels, `role="alert"` / `role="status"` announcements, icon + text labels, and responsive layout
8. **P0-1: Intra-request Contradiction Engine (`rules/contradictions.ts` + `ConflictAnalysisPanel.tsx`)** — detects conflicts inside a single request (`direct_contradiction`, `numeric_conflict`, `mutually_exclusive`, `timeline_inconsistency`, `technical_conflict`, `conditional_conflict`, plus `budget_scope_tension` tagged strictly as a potential risk), deterministically verifies both quotes before displaying, and requires an explicit user explanation + audit log entry to mark `Resolved` or `Not a conflict`
9. **P0-2: Requirement Traceability & Provenance (`rules/traceability.ts` + `TrustSummary.tsx`)** — assigns collision-safe canonical IDs (`REQ-001`, `REQ-002`, ...) that remain stable across edits and reply merges, tracks source offsets, `origin` (`Rules` / `AI` / `User`), `approvalStatus` (`Pending` / `Approved` / `Rejected`), explicit dependency links, modification history, search by ID or description, and a non-inflated provenance ledger summary
10. **P0-3: Independent Evaluation Framework (`evaluation/`)** — separates `regression` (`30` cases), `development` (`6` cases), and unseen `held_out` (`8` cases) datasets, benchmarks `rules_only`, `ai_only`, and `combined` modes separately, and computes Precision, Recall, F1, Missing coverage, Contradiction P/R, Quote verification rate, Unsupported brief claims, and Duplicate rate with explicit unlabelled handling
11. **P1-1: Optional Authentication (`Supabase Auth`)** — email/password sign-in, registration, email verification, password recovery, profile management, session restoration, automatic state wipe on logout/expiry, and account deletion while keeping anonymous Mode A frictionless
12. **P1-2 & P1-3: Persistent Workspaces & Analysis History (`api/projects.ts`, `api/analyses.ts`)** — project creation, filtering/sorting/duplication/archiving/deletion, explicit "Save to project" persistence (never reporting success before backend confirmation), and immutable preservation of original client requests across edits
13. **P1-4: Immutable Brief Versioning & Diffing (`api/versions.ts`, `rules/versionDiff.ts`)** — append-only brief snapshots (`v1`, `v2`, ...) enforcing immutability at both API and PostgreSQL trigger levels, plus structured comparison using stable P0 `REQ-XXX` identifiers
14. **P1-5 & P1-6: Client Share Links, Portal & Partial Merging (`api/share.ts`, `api/portal.ts`, `ClientPortalPage.tsx`)** — CSPRNG share tokens stored strictly as SHA-256 hashes with expiry and revocation controls, account-free client portal excluding private developer data, and partial owner review workflows creating a new brief version on approval
15. **P1-7: Append-Only Activity Timeline (`api/activity.ts`)** — chronological workspace audit trail recording lifecycle events without logging sensitive raw request prose

## Privacy, Security & Data Retention

- **Mode A (Anonymous / Stateless):** Requests stay in browser memory only during handling, HTTP responses carry `Cache-Control: no-store`, and `api/analyze.ts` never persists or logs request text, API keys, or model payloads.
- **Mode B (Persistent Workspaces):** Saved projects, analyses, immutable brief versions, share-link hashes, client submissions, and append-only activity events persist in PostgreSQL (`supabase/migrations/`) only when signed in and saved explicitly. PostgreSQL Row Level Security (`0002_p1_rls_policies.sql`) and server-side JWT verification isolate all data by owner/member permissions.
- **Share Links & Client Portal:** Clients access portals via random tokens whose SHA-256 digest is checked server-side against expiry and revocation timestamps; expired (`410`) or revoked (`403`) tokens are rejected immediately. Portal responses omit internal AI observability metadata and unapproved workspace activity.
- **Input & output hardening:** Client input is capped at `10,000` characters (`ANALYZE_MAX_INPUT_CHARS`), wrapped in escaped `<client_request>` prompt delimiters, and all AI output passes Zod schema + HTML-tag sanitization before rendering as plain React text.
- **Rate limiting:** Uses Upstash Redis REST (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) with SHA-256 hashed client IPs across `POST /api/analyze` (`ANALYZE_RATE_LIMIT_RPM`) and client portal endpoints (`PORTAL_RATE_LIMIT_RPM`), falling back to explicit `instance-fallback` limiting when Redis is unconfigured.
- **Third-party LLM provider retention:** When `AI_API_KEY` is configured for `full` mode, request text is transmitted server-side to the configured provider (`generativelanguage.googleapis.com` or `AI_BASE_URL`). Review your provider's API data-retention policy before submitting confidential client data, or leave `AI_API_KEY` unset for local `rules_only` analysis.

## Project Structure

```
spastata/
├── src/
│   ├── components/         # layout, input, analysis, auth, workspace, portal, brief, questions, ui
│   ├── hooks/              # useSpastataWorkspace, useAuthSession, useToast
│   ├── lib/                # types, schemas, supabaseClient, quoteUtils, briefBuilder, exportBrief
│   ├── pages/              # HomePage
│   └── services/           # ai/, analysis/, analysisService, workspaceClient
├── api/
│   ├── analyze.ts          # Stateless Mode A POST /api/analyze route
│   ├── auth.ts             # Profile read/update & account cascade deletion
│   ├── projects.ts         # Persistent project CRUD, duplicate, archive & hydration
│   ├── analyses.ts         # Persistent analysis CRUD & partial client-submission review
│   ├── versions.ts         # Immutable brief version creation & structured REQ-XXX diffing
│   ├── share.ts            # Owner share link generation (CSPRNG + SHA-256) & revocation
│   ├── portal.ts           # Unauthenticated rate-limited token portal (GET/POST)
│   ├── scope.ts            # P2 Scope Baselines, Change Detection, Drift/Impact & Approvals
│   ├── specs.ts            # P3 Specification Studio CRUD & versioned revisions
│   ├── documents.ts        # P4 Secure Document Ingestion & Multi-Doc Intelligence
│   ├── integrations.ts     # P5 GitHub/Jira/Linear/Slack + P6 Search & Notifications
│   ├── activity.ts         # Append-only project & user activity timeline
│   ├── _auth.ts            # Server-only JWT Bearer verification & token hashing
│   ├── _supabase.ts        # Server-only Supabase admin/user clients
│   ├── _workspaceStore.ts  # Supabase PostgreSQL repository + test in-memory store
│   ├── _scopeStore.ts      # Pure P2 proposal review helpers & SQL row mappers
│   ├── _finalStore.ts      # Pure P3–P6 row mappers & permission-scoped search
│   ├── _integrations.ts    # AES-256-GCM encryption, SSRF guard, HMAC & issue/Slack adapters
│   ├── _env.ts             # Server-only Zod environment validation
│   └── _rateLimit.ts       # Upstash Redis REST + instance fallback rate limiter
├── supabase/
│   └── migrations/         # 0001..0006 relational schemas & RLS policies (+down scripts)
├── rules/
│   ├── vagueTerms.ts       # Contextual vague-term detector (33 terms, 6 categories)
│   ├── extractors.ts       # Numbers, dates, currencies, durations, technologies
│   ├── quoteVerifier.ts    # Deterministic bounded substring verifier
│   ├── contradictions.ts   # Intra-request contradiction detector & AI conflict verifier
│   ├── traceability.ts     # Collision-safe REQ-XXX IDs, dependencies, history & trust summary
│   ├── versionDiff.ts      # Structured brief version diff engine by REQ-XXX ID
│   ├── scopeBaseline.ts    # P2 immutable approved baseline builder & conflict guardrails
│   ├── scopeChangeDetector.ts # P2 added/modified/removed/conflict/uncertain change classifier
│   ├── scopeImpact.ts      # P2 11-dimension impact analyzer (unknown timeline/budget safe)
│   ├── scopeDrift.ts       # P2 multi-axis scope drift summary (never naive %)
│   ├── dependencyGraph.ts  # P2 dependency traversal & inferred prerequisite mapper
│   ├── scopeReport.ts      # P2 13-section Markdown/Print Scope Intelligence reporter
│   ├── specGenerator.ts    # P3 12-template PRD/SRS/Stories Specification Studio engine
│   ├── specExporter.ts     # P3 Binary PDF 1.4, binary OOXML DOCX, Markdown & TXT exporter
│   ├── documentParser.ts   # P4 PDF/DOCX/TXT/MD/EML/CSV signature-verified ingestion parser
│   ├── multiDocumentIntelligence.ts # P4 cross-document conflict, shared provenance & version diff
│   ├── deduplicate.ts      # Conservative requirement & missing-decision deduplication
│   ├── missingDecisions.ts # Contextual checklist evaluation
│   ├── questions.ts        # Prioritized client question generator
│   ├── replyMerge.ts       # Client reply & portal submission merging + partial review
│   ├── analyzer.ts         # Main deterministic pipeline
│   └── checklists/         # website, app, design, content, other
├── evaluation/
│   ├── datasets/           # Separated regression, development, and held_out splits
│   ├── metrics.ts          # P/R/F1, verification, duplicate & unsupported-claim evaluators
│   ├── runner.ts           # Multi-mode benchmark runner (rules_only, ai_only, combined)
│   ├── report.ts           # Reproducible Markdown & structured evaluation reporter
│   └── types.ts            # Evaluation framework schemas & types
└── tests/
    ├── unit/               # Vitest + React Testing Library unit, integration & security suites
    └── testset/            # 30 manually labelled client requests + metric checks
```

## Getting Started

```bash
git clone https://github.com/<your-username>/spastata.git
cd spastata
npm install
cp .env.example .env     # server-side only; never prefix API keys with VITE_
npm run dev              # start Vite frontend + local /api/analyze dev middleware
npm run dev:api          # run Vercel CLI locally (requires Vercel CLI auth)
npm test                 # run Vitest unit, integration, and 30-request testset suites
npm run evaluate         # generate evaluation/results/*.json and evaluation/trust_report.md
npm run typecheck        # strict TypeScript checks across src/, api/, rules/, and tests/
npm run lint             # eslint .
npm run build            # typecheck + production Vite build
```

### Environment Configuration

Configure these server-side variables in `.env` (local) or Vercel Project Settings (production):

| Variable                           | Default                                 | Purpose                                                                     |
| ---------------------------------- | --------------------------------------- | --------------------------------------------------------------------------- |
| `AI_PROVIDER`                      | `openai`                                | `gemini`, `openai`, or `openai-compatible`                                  |
| `AI_API_KEY`                       | _(unset)_                               | Server-side provider API key; if unset, API falls back to `rules_only`      |
| `AI_MODEL`                         | `gemini-3.5-flash-lite` / `gpt-4o-mini` | Provider model identifier                                                   |
| `AI_BASE_URL`                      | Provider API URL                        | `https://generativelanguage.googleapis.com/v1beta` or OpenAI-compatible URL |
| `AI_TIMEOUT_MS`                    | `12000`                                 | Request timeout for AI extraction (`1000`–`60000` ms)                       |
| `ANALYZE_MAX_INPUT_CHARS`          | `10000`                                 | Maximum input length                                                        |
| `ANALYZE_RATE_LIMIT_RPM`           | `20`                                    | Requests per minute per hashed IP on `/api/analyze`                         |
| `PORTAL_RATE_LIMIT_RPM`            | `30`                                    | Requests per minute per hashed IP on `/api/portal`                          |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | _(unset)_                               | Optional shared Redis credentials for cross-instance rate limiting          |
| `SUPABASE_URL`                     | _(unset)_                               | Supabase project URL (server-side PostgreSQL & Auth)                        |
| `SUPABASE_ANON_KEY`                | _(unset)_                               | Supabase anon/public key used for scoped client/JWT verification            |
| `SUPABASE_SERVICE_ROLE_KEY`        | _(unset)_                               | Server-only service-role key (NEVER prefix with `VITE_`)                    |
| `VITE_SUPABASE_URL`                | _(unset)_                               | Frontend public Supabase URL for Mode B optional Auth UI                    |
| `VITE_SUPABASE_ANON_KEY`           | _(unset)_                               | Frontend public Supabase anon key for Mode B browser Auth session           |
| `INTEGRATION_ENCRYPTION_KEY`       | _(ephemeral dev key)_                   | Server-only AES-256-GCM key encrypting P5 integration tokens at rest        |
| `INTEGRATION_WEBHOOK_SECRET`       | _(unset)_                               | Server-only HMAC-SHA256 secret verifying external webhook deliveries        |
| `OCR_PROVIDER`                     | `auto`                                  | `auto`, `local-tesseract`, `http-worker`, or `disabled` for scanned PDFs    |
| `OCR_ALLOW_THIRD_PARTY`            | `false`                                 | Explicit opt-in required before sending PDFs to remote `OCR_WORKER_URL`     |
| `OCR_WORKER_URL` / `TOKEN`         | _(unset)_                               | HTTPS external OCR worker URL & server-side bearer token for Vercel deploys |
| `DEMO_SESSION_SECRET`              | _(recommended in prod)_                 | Server-only HMAC signing secret (`>=16` chars) for public demo tokens       |

## Public Demo Experience & Personas

Spastata includes three zero-signup public demo personas accessible from the landing page (`Try Demo` / **Explore Spastata by role**) and backed by server-signed ephemeral tokens (`POST /api/auth { action: "start_demo" }`):

1. **Freelancer Demo — Alex Morgan:** 2 fictional client projects (`Harbor Roast Coffee` & `Greenleaf Dental`) showcasing vague terms, intra-request contradictions, missing decisions, `v1 -> v2` versions, and a pending client reply.
2. **Agency Demo — Jordan Lee:** 3 projects across `active`, `completed`, and `draft` statuses (`Northstar Retail`, `Meridian Studio`, `Civic Docs`) with an approved scope baseline, `v1 -> v3` version comparison, pending scope drift proposals, and a generated PRD.
3. **Client Demo — Taylor Smith:** Shared client review portal (`Oakridge Clinic — Patient Web Portal`) pre-loaded via `demo-client-taylor-smith-v1` to inspect Confirmed evidence quotes, contradictions, and open clarification questions without registration.

Demo workspaces are isolated per visitor session in server memory (`api/_demoStore.ts`), separated from real user records by both API checks and PostgreSQL RLS (`0008_demo_isolation.sql`), and blocked server-side (`403 DEMO_RESTRICTED`) from destructive deletions, credential edits, or external integrations. See [docs/DEMO_ARCHITECTURE.md](docs/DEMO_ARCHITECTURE.md) for seed/reset CLI usage (`npm run seed:demo`, `npm run reset:demo`) and deployment notes.

## Deployment (Vercel & Supabase)

1. Apply database migrations in `supabase/migrations/` (`0001` through `0008`) in numerical order against your Supabase PostgreSQL project (`0008_demo_isolation.sql` adds `is_demo` RLS isolation). Reversible `.down.sql` scripts are included alongside every migration. Authentication uses **Email/Password only** via Supabase Auth — no Google OAuth setup is required (if Google OAuth was previously enabled on your Supabase/Google Cloud dashboards, revoke that provider manually in your cloud console).
2. Optional for persistent DB demo rows: configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DEMO_SESSION_SECRET`, then run `npm run seed:demo` (or `npm run reset:demo`). Ephemeral public demo sessions also work out-of-the-box without Supabase configuration.
3. Push the repository to GitHub and import it into Vercel (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`). Total `api/` routes remain strictly within Vercel Hobby's 12-function limit (`12` serverless routes).
4. [vercel.json](vercel.json) routes `/api/*` to serverless functions, rewrites SPA paths (including `/portal/:token`) to `index.html`, and attaches security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`).
5. Add `AI_*`, optional `UPSTASH_REDIS_*`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and optional `INTEGRATION_*` variables in Vercel Environment Variables. Leaving `SUPABASE_*` unset keeps Mode A anonymous analysis & ephemeral document parsing working seamlessly while Mode B storage routes return `503 WORKSPACE_UNCONFIGURED`.
6. Deploy and smoke test `POST /api/analyze`, `POST /api/projects`, `GET/POST /api/scope`, `/api/specs`, `/api/documents`, `/api/integrations`, and `/portal/<token>`.

## Measured Quality, Round 3 Governance & Limitations

Measured across the separated `regression` (`30` cases), `development` (`14` cases), and fresh unseen synthetic `held_out` (`20` cases) evaluation splits in deterministic `rules_only` mode (`evaluation/` + `tests/testset/`):

> **Dataset Provenance Note:** Real third-party external client requests collected = **0 / 20** (shortfall: **20**). All 64 evaluated cases are synthetic anonymised benchmark scenarios; see [evaluation/trust_report.md](evaluation/trust_report.md) and [evaluation/annotations/real_client_intake_schema.json](evaluation/annotations/real_client_intake_schema.json).

**Regression split (`30` co-developed requests, `tests/testset/`):**

- **Confirmed precision / recall:** `66/66` (`100.0%`) / `58/58` (`100.0%`)
- **Vague-term detection recall:** `44/44` (`100.0%`)
- **Missing-decision coverage:** `72/72` (`100.0%`)
- **Quote verification success:** `114/114` (`100.0%`)
- **Unsupported brief claims & duplicate rate:** `0` unsupported claims, `0.0%` duplicate findings

**Fresh unseen held-out split (`20` post-freeze synthetic requests, `evaluation/datasets/heldOut.ts`, `rules_only`):**

- **Confirmed precision / recall / F1:** `48/49` (`98.0%`) / `48/49` (`98.0%`) / `98.0%`
- **Unclear precision / recall:** `18/18` (`100.0%`) / `18/19` (`94.7%`)
- **Missing-decision coverage:** `37/40` (`92.5%`)
- **Vague-term precision / recall:** `16/16` (`100.0%`) / `16/17` (`94.1%`)
- **Contradiction precision / recall:** `3/3` (`100.0%`) / `3/4` (`75.0%`)
- **Quote verification success:** `73/73` (`100.0%`)
- **Unsupported brief claims & duplicate rate:** `0` unsupported claims, `0.0% (0/221)` duplicate findings

**Round 3 Documentation & Reports:**

- [evaluation/trust_report.md](evaluation/trust_report.md) — Held-out & development evaluation metrics (`rules_only` JSON/Markdown + offline status for `ai_only` and `combined`)
- [evaluation/failure_register.md](evaluation/failure_register.md) — Registered failure cases and fixes (`FC-01`, `FC-02`, `FC-03`)
- [evaluation/guidelines.md](evaluation/guidelines.md) & [evaluation/methodology.md](evaluation/methodology.md) — Independent annotation and scoring specification
- [docs/PRIVACY_AND_SECURITY_REPORT.md](docs/PRIVACY_AND_SECURITY_REPORT.md) — Privacy model (`sessionStorage` multi-round history, zero-server `/answer#<fragment>` URL design, and threat model)
- [docs/ACCESSIBILITY_AUDIT.md](docs/ACCESSIBILITY_AUDIT.md) — WCAG 2.2 AA review, fixes, and pending manual screen-reader test plan
- [docs/USER_FEEDBACK_TRIAGE.md](docs/USER_FEEDBACK_TRIAGE.md) — Critical/High/Medium/Low issue resolution ledger
- [docs/OCR_ARCHITECTURE.md](docs/OCR_ARCHITECTURE.md) — Hybrid native + OCR PDF ingestion pipeline, provider setup, and Vercel worker deployment guide
- [docs/DEMO_ARCHITECTURE.md](docs/DEMO_ARCHITECTURE.md) — Public Demo personas, isolation architecture, RLS policies, seed/reset workflow, and security limitations

**Known limitations:** Real-world external client request intake stands at `0/20` (benchmark uses synthetic unseen prompts); live `ai_only` and `combined` evaluation against external Gemini/OpenAI endpoints stays marked `skipped_offline` unless executed with `RUN_LIVE_AI_EVAL=1`; and manual screen-reader verification (NVDA/VoiceOver/Orca) remains pending human testing outside headless Linux.

## Roadmap

| Round                   | Goal                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Round 1: The Plan**   | Define problem, users, workflow, stack and scope; start survey and interviews; set up repo and test-set template |
| **Round 2: The Build**  | Working end-to-end MVP: paste, analyze, verify, review, edit, copy; deploy; start I1                             |
| **Round 3: The Finish** | Deliver I1, I2, I3; fix issues from testing; polish UX and accessibility; final accuracy check                   |

**After the event:** reply tracking with brief version history, reusable templates per project type, PDF and Word export, shareable read-only links, optional email/chat integrations, multi-language support (including Indian languages), scope-change detection, and a benchmark of real vague requests.

## Team

| Field     | Details                               |
| --------- | ------------------------------------- |
| Team name | Spastata                              |
| Team lead | Adarsh More (adarshdmore19@gmail.com) |

**Declaration:** We develop the product during the official build window. We'll disclose existing libraries and templates, along with any significant AI tools used in building (e.g. coding assistants), in the Round 2 and 3 submissions.
