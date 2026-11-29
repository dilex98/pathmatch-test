# Path Match: frozen test copy

A frozen copy of [Path Match](https://molu221.github.io/Path_Match_V1/) for measuring the matching, before and after each change.
It is **not** the live site and is never updated by the daily job collection.

| Folder | What it is |
|---|---|
| `before/` | Today's matching, frozen. Code from Molu221/Path_Match_V1 at `e4ff8af`, jobs from the Nov 13, 2026 refresh (79,062 postings). |
| `infer-before/` | Baseline for the inference engine (Part 2: skills that go together). The live site of Nov 20, 2026: code at `a25d2e4`, jobs from the Nov 18, 2026 refresh (80,291 postings), clock fixed to **Nov 19, 2026, 12:00 (Montreal)**. Compare only with the inference copies that follow it. |
| `infer-after/` | Inference engine, Part 2: skills that usually go with yours, learned by `tools/skill_pairs.py` from the postings and asked about on the CV page (counted only once ticked). Results and checks in `infer-after/NOTES.md`. Tests: `node tests/infer.test.js`, `python3 -m unittest tests/test_skill_pairs.py`. |
| `gaps-after/` | I-24, on the Inference baseline: loose single words and degree phrases no longer count as skills; the occupation reading lists OaSIS skills only and no longer says "Gap". Results in `gaps-after/NOTES.md`. Test: `node tests/gaps.test.mjs`. |
| `ai-after/` | The AI skill reader (version 2, Nov 29), on `gaps-after/`: our own model reads the CV's work sentences and the postings' requirements in the browser. Strict finds count and show their sentence; bold finds are "please confirm" tick boxes. Fixes from the sample CVs (P1-P7), the AI on postings (B), a meaning model as second teacher (C, `labels-silver/`), no-skill lines (D, `hard_negatives/`). Results in `ai-after/NOTES.md`. Tests: `ai_regress`, `posting_ai`, `negatives`, `ai`, `reader`. |

- The page clock is fixed to **Nov 14, 2026, 12:00 (Montreal)**, so rules based on dates (old postings, internship terms) give the same result every time.
- A bar at the bottom of every page says which version you are looking at.
- CVs are read in the browser and are never uploaded. **Never commit a CV to this repo.**
- Improvements are tested here first (`after-1/`, `after-2/`, ...) on the same jobs, then proposed to the live site by pull request.
