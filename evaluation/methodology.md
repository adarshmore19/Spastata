# Spastata Evaluation Methodology & Metric Definitions

## 1. Dataset Split Governance

Spastata enforces strict separation (`assertDatasetsSeparated`) across three splits:

1. **`regression` (`REGRESSION_DATASET` — 30 cases):** Co-developed with Phase 2 rules; measures regression stability only.
2. **`development` (`DEVELOPMENT_DATASET` — 14 cases):** Used for error analysis and rules refinement (`FC-01`..`FC-03`), including `dev-07..dev-14` graduated from legacy evaluation after exposing rule bugs.
3. **`held_out` (`HELD_OUT_DATASET` — 20 cases):** Fresh unseen synthetic benchmark authored post-rule-freeze and never used for tuning rules or prompts.

> **Important Disclosure:** Real external third-party client requests collected = **0 / 20** (shortfall: **20**). All 64 cases currently evaluated are synthetic benchmark scenarios, explicitly distinguished from genuine client submissions.

## 2. Evaluation Modes

- **`rules_only`:** Authoritative deterministic engine (`rules/analyzer.ts`) with no AI calls.
- **`ai_only`:** Isolated AI extraction provider passed through deterministic Zod schema + quote verification (`runAiOnlyAnalysis`), without Phase 2 deterministic signals or checklists.
- **`combined`:** Full production pipeline (`runAnalysisPipeline`), merging deterministic rules and quote-verified AI candidates conservatively.

## 3. Exact Metric Definitions

- **Precision (`Confirmed`, `Unclear`, `Vague`, `Contradiction`):** `TP / Total Predicted` across cases where the corresponding `expected*` field is annotated. Unannotated cases increment `unlabelledCases` and are excluded from both numerator and denominator.
- **Recall (`Confirmed`, `Unclear`, `Vague`, `Contradiction`):** `TP / Total Annotated Gold Items`.
- **F1:** `2 * Precision * Recall / (Precision + Recall)`.
- **Missing-Decision Coverage:** `Matched Expected Missing Checklist IDs / Total Expected Missing IDs`.
- **Evidence Quote Verification Success:** `Verifiable Emitted Quotes (exact or whitespace-normalized match in originalText) / Total Emitted Quotes across Confirmed, Unclear, and Conflicts`.
- **AI Proposal Verification Rate:** `Verified AI-origin Requirements / (Retained AI Requirements + Discarded AI Proposals)`. Schema validation alone never increments this numerator.
- **Unsupported Brief Claims:** Count of `brief.confirmedItems` lacking `Confirmed` status or failing quote verification against `originalText`. Target = `0`.
- **Duplicate Finding Rate:** `Duplicate Requirement + Missing IDs / Total Findings`.
- **Category-Level Reporting:** Metrics are reported both in aggregate and segmented by `projectType` (`website`, `app`, `design`, `content`, `other`) so weak categories are visible.
