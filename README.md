# Spastata

> Turn a vague project request into a clear, editable brief, without inventing a single detail.

**Team Spastata** | CodeAstra, Round 1: The Plan | Team lead: Adarsh More

---

## The Problem

Freelancers and small teams get project requests over chat and email, and those requests are usually incomplete. Take *"Build a modern website quickly."* How many pages? Which features? Who supplies the content? What does "quickly" mean? What counts as done?

When the builder guesses, client and builder end up expecting different results. The gap shows up late, when it's expensive to fix and the relationship is already strained.

Spastata runs on one rule: nothing appears as fact unless the client's own words support it. A tool that fills gaps with plausible content causes the exact harm it's meant to prevent. So we treat this as a trust problem, and the text generation comes second.

## What Spastata Does

The user pastes one request and gets back one reviewed, editable brief. It contains:

- Every point labelled **Confirmed**, **Unclear** or **Missing**. Confirmed and Unclear items quote the client's exact words.
- Flags on vague terms ("modern", "simple", "ASAP") and on key undecided matters: pages, content owner, deadline, definition of done.
- A brief and deliverables checklist built **only** from Confirmed details. Everything else reads "To be confirmed."
- A short, prioritized list of client questions, ready to copy and send.
- Full editing and copying of the result. No integrations.

| Label | Meaning | Rule the system enforces |
| --- | --- | --- |
| **Confirmed** | The client stated it clearly (e.g. "5 pages", "deadline 30 June") | Must carry a quoted phrase that appears word for word in the original text |
| **Unclear** | Stated, but ambiguous (e.g. "modern", "ASAP", "simple") | Must quote the phrase and say why it is ambiguous |
| **Missing** | An important decision the request doesn't settle (e.g. who supplies content) | No quote; shown as "To be confirmed"; generates a client question |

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

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React + TypeScript + Vite; Tailwind CSS | Quick to build. Strong typing keeps the item schema consistent between server and UI, and components suit live-editable panels. |
| Backend | Node.js serverless API route | One language end to end. Stateless, so user requests are never stored. |
| AI model | Large language model via API, structured JSON output only | Natural-language requests vary too much for rules alone, and structured output makes results checkable. |
| Validation | Zod schemas | Rejects malformed model output before it reaches the UI. |
| Rules layer | Deterministic TypeScript modules | Vague-word lexicon, date and number regex, per-project-type checklists. Predictable, testable, works offline, and double-checks the model. |
| Testing | Vitest + a 25 to 30 request test set | Measures label accuracy and quote validity as prompts change. |
| Hosting | Vercel (or Netlify); public GitHub repo | Free deployment and a public link. |

### How we stop silent invention

Language models want to be helpful, so they fill gaps. That's the failure this product has to avoid. Spastata treats the model as an **untrusted proposer**:

1. **Constrained output.** The model can only return items shaped like `{category, label, quote, reason}`. It never writes the brief.
2. **Quote verification.** Code checks that each quote is a verbatim substring of the original text, after whitespace normalization. A Confirmed item without a valid quote is demoted or dropped automatically.
3. **Template-built brief.** Code generates the brief and checklist from verified Confirmed items only. Any field without a confirmed source prints "To be confirmed."
4. **Missing items from checklists.** Missing decisions come from per-project-type checklists (website, app, design, content, other), refined by the model. That keeps the list consistent and easy to explain.
5. **Graceful degradation.** If the API fails or returns invalid output twice, the rules layer still flags vague terms, dates and standard missing decisions. The user is told the review is basic.

## Features

**Core (MVP)**

1. Request input and original-text panel
2. Extraction of explicit details (deliverables, features, constraints, dates, responsibilities), only when stated
3. Confirmed / Unclear / Missing labelling
4. Vague-term and undecided-decision detection
5. Editable brief and checklist
6. Prioritized client questions (typically 5 to 8, High / Medium / Low), one-click copy
7. Copy and export as plain text or Markdown, plus a print-friendly view

**Named improvements**

- **I1: Quote-verification guard.** Server-side proof that every cited phrase exists in the request, with a visible "verified quote" indicator.
- **I2: Client reply merge.** Paste the client's answer and the affected items update and resolve.
- **I3: Reliability and accessibility.** Offline rules-based fallback, keyboard navigation, screen-reader labels, color plus text or icon labels (never color alone), responsive layout.

## Responsible Design

- **Privacy:** Requests are processed in memory and never stored or logged. Users are told this before sending, advised not to paste confidential data, and given a simple redaction hint.
- **Security:** The API key stays server-side, input length is limited, output is escaped (no raw HTML rendering), and basic rate limiting is applied.
- **Human oversight:** Users can change every label and sentence. Nothing goes to the client automatically. An on-screen note says the review is a draft for a human to check.

## Planned Project Structure

```
spastata/
├── src/                    # React + TypeScript frontend
│   ├── components/         # Input, side-by-side review, brief editor, questions
│   ├── lib/                # Shared types, Zod schemas, export helpers
│   └── App.tsx
├── api/
│   └── analyze.ts          # Serverless route: orchestrates rules + LLM + verification
├── rules/                  # Deterministic layer
│   ├── vagueTerms.ts       # Lexicon: modern, simple, quick, ASAP, clean, user-friendly...
│   ├── extractors.ts       # Date and number regex
│   └── checklists/         # Per-project-type missing-decision checklists
├── tests/
│   ├── unit/               # Vitest unit tests
│   └── testset/            # 25 to 30 anonymized requests with expected outputs
└── README.md
```

## Getting Started

> We build the product during the official build window (Rounds 2 and 3). The commands below show the intended setup and will be finalized then.

```bash
git clone https://github.com/<your-username>/spastata.git
cd spastata
npm install
cp .env.example .env     # add your LLM API key (server-side only)
npm run dev              # start the app locally
npm test                 # run Vitest unit tests and the test set
```

## Quality Targets

We measure these on our own test set:

- 100% of Confirmed items carry a verbatim quote
- No unsupported detail appears in the generated brief
- At least 90% of planted vague terms are flagged
- The key missing decisions in each test request are surfaced

## Roadmap

| Round | Goal |
| --- | --- |
| **Round 1: The Plan** | Define problem, users, workflow, stack and scope; start survey and interviews; set up repo and test-set template |
| **Round 2: The Build** | Working end-to-end MVP: paste, analyze, verify, review, edit, copy; deploy; start I1 |
| **Round 3: The Finish** | Deliver I1, I2, I3; fix issues from testing; polish UX and accessibility; final accuracy check |

**After the event:** reply tracking with brief version history, reusable templates per project type, PDF and Word export, shareable read-only links, optional email/chat integrations, multi-language support (including Indian languages), scope-change detection, and a benchmark of real vague requests.

## Team

| Field | Details |
| --- | --- |
| Team name | Spastata |
| Team lead | Adarsh More (adarshdmore19@gmail.com) |

**Declaration:** We develop the product during the official build window. We'll disclose existing libraries and templates, along with any significant AI tools used in building (e.g. coding assistants), in the Round 2 and 3 submissions.
