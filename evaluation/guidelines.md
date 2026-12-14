# Spastata Independent Evaluation — Annotation & Anonymisation Guidelines

Version: 1.0  
Status: Active

## 1. Purpose

These guidelines define how human annotators label client project requests independently of Spastata's output. System outputs must never be copied into ground-truth labels.

## 2. Eligibility & Anonymisation Rules for Real-World Client Requests

Before an external request enters the held-out dataset:

1. **Consent / Permission:** Record written consent from the contributing freelancer or team in `real_client_intake_schema.json`.
2. **PII Redaction:** Remove all person names, emails, phone numbers, company/client domain names, street addresses, and invoice references. Replace with neutral placeholders (e.g., `"the clinic"`, `"our retail team"`).
3. **Confidential Business Data Redaction:** Remove proprietary financials, credentials, URLs, and trade secrets while preserving project structure, numbers, dates, and ambiguity cues.
4. **Meaning Preservation:** Never clean up grammar, resolve vague terms, or normalize contradictions during anonymisation.

## 3. Classification & Label Schema

For every request, annotate independently:

- **Confirmed requirements (`expectedConfirmed`):** Verbatim phrases explicitly specifying scope quantities, named technologies, budgets, deadlines (with clear deadline context), or explicit team responsibilities.
- **Unclear requirements (`expectedUnclear`):** Verbatim phrases expressing ambiguous goals (e.g., `"clean"`, `"fast"`, `"asap"`) or dates lacking clear deadline context (e.g., `"tentatively discussed December 5"`).
- **Vague terms (`expectedVagueTerms`):** Subjective adjectives/phrases requiring clarification; exclude literal technology names (e.g., `"FastAPI"` is not vague `"fast"`).
- **Missing decisions (`expectedMissing`):** Checklist decision IDs omitted from the request (e.g., `website-content`, `app-auth`).
- **Contradictions (`expectedContradictions`):** Conflicting clause pairs (`direct_contradiction`, `numeric_conflict`, `mutually_exclusive`, `timeline_inconsistency`, `budget_scope_tension`, `technical_conflict`, `conditional_conflict`).
- **Evidence spans (`evidenceSpans`):** Exact substring quote + optional character offsets proving why an item exists.

## 4. Dual-Annotator Adjudication

- When two annotators disagree on Confirmed vs Unclear (e.g., uncertain date vs hard deadline), apply Spastata's conservative rule: **classify as Unclear unless evidence confirms intent without inference**.
- Record every disagreement and resolution in `evaluation/annotations/adjudication_log.md`.
