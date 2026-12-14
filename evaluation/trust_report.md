# Spastata Independent Evaluation & Trust Report

- **Generated At:** 2026-12-13T08:45:55.934Z
- **Software Version:** spastata@0.1.0
- **Extraction Prompt Version:** 1.1.0
- **Evaluation Settings:** Deterministic `rules_only` executed cleanly offline; `ai_only` and `combined` require `RUN_LIVE_AI_EVAL=1` with server-side provider credentials (current status: `skipped_offline`).

## Dataset Provenance & Collection Disclosure (Honest Audit)

- **Real-world anonymized external client requests collected:** **0 / 20** (shortfall: **20**). No external third-party client project requests with publication permission exist in this repository yet. Synthetic benchmark cases are **not** presented as real external client submissions.
- **Synthetic Benchmark Splits Evaluated:** 30 regression cases (co-developed with Phase 2 rules), 14 development cases (used for failure-register fixes), and **20 fresh unseen synthetic held-out cases** (`held_out`, authored after rule freeze and never used for tuning).
- **Dataset Separation Check:** `assertDatasetsSeparated(...)` verified zero ID collisions and zero normalized text overlaps across all 64 cases.

---

# Spastata Evaluation Report (held_out)

- **Status:** completed
- **Evaluated At:** 2026-12-13T08:45:55.934Z
- **Dataset Size:** 20 cases
- **Composition:** website=5, app=5, design=4, content=3, other=3
- **Model Config:** provider=none, model=rules-only, promptVersion=1.1.0

## Mode: rules_only

- **Average Latency:** 0.34 ms/request
- **Confirmed Precision:** 98.0% (48/49)
- **Confirmed Recall:** 98.0% (48/49)
- **Confirmed F1:** 98.0%
- **Unclear Precision:** 100.0% (18/18)
- **Unclear Recall:** 94.7% (18/19)
- **Missing Coverage:** 92.5% (37/40)
- **Vague Precision:** 100.0% (16/16)
- **Vague Recall:** 94.1% (16/17)
- **Contradiction Precision:** 100.0% (3/3)
- **Contradiction Recall:** 75.0% (3/4)
- **Quote Verification Success:** 100.0% (73/73)
- **AI Proposal Verification Rate:** N/A (0/0; 0 unlabelled)
- **Unsupported Brief Claims:** 0
- **Duplicate Finding Rate:** 0.0% (0/221)

### Category-Level Breakdown

| Project Type | Cases |  Confirmed P   |  Confirmed R   |  Missing Cov.  |       Conflict R        |  Quote Verif.  |
| :----------- | :---: | :------------: | :------------: | :------------: | :---------------------: | :------------: |
| website      |   5   | 92.3% (12/13)  | 100.0% (12/12) |  80.0% (8/10)  |      100.0% (1/1)       | 100.0% (18/18) |
| app          |   5   | 100.0% (12/12) | 100.0% (12/12) | 100.0% (10/10) |       66.7% (2/3)       | 100.0% (19/19) |
| design       |   4   | 100.0% (10/10) | 100.0% (10/10) |  100.0% (8/8)  | N/A (0/0; 0 unlabelled) | 100.0% (15/15) |
| content      |   3   |  100.0% (5/5)  |  83.3% (5/6)   |  100.0% (6/6)  | N/A (0/0; 0 unlabelled) |  100.0% (8/8)  |
| other        |   3   |  100.0% (9/9)  |  100.0% (9/9)  |  83.3% (5/6)   | N/A (0/0; 0 unlabelled) | 100.0% (13/13) |

### Failure Cases

- `hold-01` [website] (missing / false_negative): Missed expected Missing decision "website-hosting"
- `hold-03` [website] (missing / false_negative): Missed expected Missing decision "website-payment"
- `hold-05` [website] (confirmed / false_positive): Unannotated Confirmed quote returned "$100000"
- `hold-06` [app] (contradiction / false_negative): Missed expected direct_contradiction conflict ("work offline" vs "sync with the cloud in real time")
- `hold-14` [design] (unclear / false_negative): Missed expected Unclear quote "Clean"
- `hold-14` [design] (vague / false_negative): Missed planted vague term "Clean"
- `hold-15` [content] (confirmed / false_negative): Missed expected Confirmed quote "Client will provide product documentation and technical copy"
- `hold-20` [other] (missing / false_negative): Missed expected Missing decision "other-constraints"

---

# Spastata Evaluation Report (development)

- **Status:** completed
- **Evaluated At:** 2026-12-13T08:45:55.924Z
- **Dataset Size:** 14 cases
- **Composition:** website=2, app=6, design=2, content=2, other=2
- **Model Config:** provider=none, model=rules-only, promptVersion=1.1.0

## Mode: rules_only

- **Average Latency:** 0.33 ms/request
- **Confirmed Precision:** 100.0% (23/23)
- **Confirmed Recall:** 100.0% (23/23)
- **Confirmed F1:** 100.0%
- **Unclear Precision:** 100.0% (10/10)
- **Unclear Recall:** 100.0% (10/10)
- **Missing Coverage:** 100.0% (29/29)
- **Vague Precision:** 100.0% (10/10)
- **Vague Recall:** 100.0% (10/10)
- **Contradiction Precision:** 100.0% (6/6)
- **Contradiction Recall:** 100.0% (6/6)
- **Quote Verification Success:** 100.0% (45/45)
- **AI Proposal Verification Rate:** N/A (0/0; 0 unlabelled)
- **Unsupported Brief Claims:** 0
- **Duplicate Finding Rate:** 0.0% (0/155)

### Category-Level Breakdown

| Project Type | Cases |       Confirmed P       |       Confirmed R       |  Missing Cov.  |       Conflict R        |  Quote Verif.  |
| :----------- | :---: | :---------------------: | :---------------------: | :------------: | :---------------------: | :------------: |
| website      |   2   |      100.0% (4/4)       |      100.0% (4/4)       |  100.0% (4/4)  |      100.0% (1/1)       |  100.0% (7/7)  |
| app          |   6   |     100.0% (10/10)      |     100.0% (10/10)      | 100.0% (13/13) |      100.0% (5/5)       | 100.0% (20/20) |
| design       |   2   |      100.0% (5/5)       |      100.0% (5/5)       |  100.0% (4/4)  | N/A (0/0; 0 unlabelled) |  100.0% (9/9)  |
| content      |   2   |      100.0% (4/4)       |      100.0% (4/4)       |  100.0% (4/4)  | N/A (0/0; 0 unlabelled) |  100.0% (4/4)  |
| other        |   2   | N/A (0/0; 0 unlabelled) | N/A (0/0; 0 unlabelled) |  100.0% (4/4)  | N/A (0/0; 0 unlabelled) |  100.0% (5/5)  |

---

## Live AI-Only & Combined Mode Status

- **ai_only:** `skipped_offline` — Live AI-only evaluation was not executed in offline/sandbox mode. Run with RUN_LIVE_AI_EVAL=1 and configured server-side AI credentials to benchmark live AI extraction without fabricating scores.
- **combined:** `skipped_offline` — Live combined (AI + deterministic rules) evaluation was not executed in offline/sandbox mode. Run with RUN_LIVE_AI_EVAL=1 and configured server-side AI credentials to record live provider results.
- Exact structural behavior of `ai_only` and `combined` verification/demotion/rejection paths is additionally verified in Vitest (`tests/unit/evaluation.test.ts` and `tests/unit/analysisPipeline.test.ts`) using deterministic mock AI outputs.

## Summary of Corrections & Limitations

- High-impact failure fixes implemented prior to held-out run are logged in `evaluation/failure_register.md` (`FC-01`, `FC-02`, `FC-03`).
- Remaining generalization limits: held-out metrics measure unseen **synthetic** requests rather than 20 real freelancer-contributed client requests; deterministic rules still cannot infer semantic facts omitted from explicit phrasing without an active AI extraction provider.
