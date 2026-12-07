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

## Privacy, Security & Data Retention

- **Stateless application:** Requests stay in memory during handling, HTTP responses carry `Cache-Control: no-store`, and `api/analyze.ts` never logs request text, API keys, or model payloads.
- **Input & output hardening:** Client input is capped at `10,000` characters (`ANALYZE_MAX_INPUT_CHARS`), wrapped in escaped `<client_request>` prompt delimiters, and all AI output passes Zod schema + HTML-tag sanitization before rendering as plain React text.
- **Rate limiting:** Uses Upstash Redis REST (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) with SHA-256 hashed client IPs across serverless instances, falling back to explicit `instance-fallback` limiting when Redis is unconfigured.
- **Third-party LLM provider retention:** When `AI_API_KEY` is configured for `full` mode, request text is transmitted server-side to the configured provider (`generativelanguage.googleapis.com` or `AI_BASE_URL`). Review your provider's API data-retention policy before submitting confidential client data, or leave `AI_API_KEY` unset for local `rules_only` analysis.

## Project Structure

```
spastata/
├── src/
│   ├── components/         # layout, input, analysis, brief, questions, ui
│   ├── hooks/              # useSpastataWorkspace, useToast
│   ├── lib/                # types, schemas, quoteUtils, briefBuilder, exportBrief
│   ├── pages/              # HomePage
│   └── services/           # ai/ (Gemini & OpenAI providers), analysis/ (pipeline), analysisService
├── api/
│   ├── analyze.ts          # Vercel serverless POST /api/analyze route
│   ├── _env.ts             # Server-only Zod environment validation
│   └── _rateLimit.ts       # Upstash Redis REST + instance fallback rate limiter
├── rules/
│   ├── vagueTerms.ts       # Contextual vague-term detector (33 terms, 6 categories)
│   ├── extractors.ts       # Numbers, dates, currencies, durations, technologies
│   ├── quoteVerifier.ts    # Deterministic bounded substring verifier
│   ├── deduplicate.ts      # Conservative requirement & missing-decision deduplication
│   ├── missingDecisions.ts # Contextual checklist evaluation
│   ├── questions.ts        # Prioritized client question generator
│   ├── replyMerge.ts       # Client reply extraction, contradiction detection & approval merge
│   ├── analyzer.ts         # Main deterministic pipeline
│   └── checklists/         # website, app, design, content, other
└── tests/
    ├── unit/               # Vitest + React Testing Library unit & integration tests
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
| `ANALYZE_RATE_LIMIT_RPM`           | `20`                                    | Requests per minute per hashed client IP                                    |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | _(unset)_                               | Optional shared Redis credentials for cross-instance rate limiting          |

## Deployment (Vercel)

1. Push the repository to GitHub and import it into Vercel (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
2. [vercel.json](vercel.json) routes `/api/*` to serverless functions, rewrites SPA paths to `index.html`, and attaches security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`).
3. Add `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL`, and optional `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` in Vercel Environment Variables.
4. Deploy and smoke test `POST /api/analyze` alongside the UI (`Analyse` calls `/api/analyze` directly; `Run Demo` runs the explicit offline deterministic demo scenario).

## Measured Quality & Limitations

Measured across the 30-request manually labelled evaluation set (`tests/testset/`):

- **Confirmed precision / recall:** `65/65` (`100.0%`) / `58/58` (`100.0%`)
- **Vague-term detection recall:** `44/44` (`100.0%`)
- **Missing-decision coverage:** `72/72` (`100.0%`)
- **Quote verification success:** `113/113` (`100.0%`)
- **Unsupported brief claims & duplicate rate:** `0` unsupported claims, `0.0%` duplicate findings

**Known limitations:** Deterministic rules target English phrasing patterns; live AI output quality depends on the configured provider and falls back to `rules_only` on timeout/errors; and `vercel deploy` requires an authenticated Vercel CLI account/token.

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
