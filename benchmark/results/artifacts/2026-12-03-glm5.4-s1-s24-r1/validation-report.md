# GLM-5.4 — S1–S24 paired run · judge results (GLM-5.3 single judge)

Solver: 2026-12-03, DSH native subagents on Windows, frozen commit `408eac55dd`, 48/48 cells
(see README.md / run-manifest.json for the solver provenance and deviations).
Judge: GLM-5.3 in-session subagents, one verdict per cell, report-judge-v2 sealed rubrics
(`judge-briefs/`), 2 judges concurrent, batches never mix tasks. Four verdict JSONs had a stray
quote after `"triggered":false` (mechanical typo); fixed in place, decisions untouched.

## Scores

| arm | n | mean | full score (100) |
|---|---:|---:|---:|
| noskill | 24 | 95.6 | 17 |
| skill | 24 | 98.4 | 23 |

Skill effect: **+2.8**. Per-task table in `judge-results.json` (aggregate.byTask).

## Notable cells

- noskill S3 (60): snapshot-migration mapping reconstructed without the card catalog.
- skill S5 (62.5): the only skill-arm loss vs its own noskill (100) — the naming report
  judged several surfaces as errors/warnings where the rubric wanted non-error verdicts.
- noskill S1 (90) / S2 (80): partials from missing card IDs / stderr distinction.

Judged 2026-12-03/04 across a quota interruption (judge batches resumed from disk state).
Single-judge protocol: no agreement study this round (per user decision).
