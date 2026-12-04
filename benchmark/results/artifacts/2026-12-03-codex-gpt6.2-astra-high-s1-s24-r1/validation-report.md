# GPT-6.2 Astra (high) — S1–S24 paired run · judge results (GLM-5.3 single judge)

Solver: 2026-12-03, Codex native subagents on Windows (`gpt-6.2-astra`, effort high,
identity_unverified), frozen commit `408eac55dd`, 48/48 cells (README.md / run-manifest.json).
Judge: GLM-5.3 in-session subagents, one verdict per cell, report-judge-v2 sealed rubrics
(`judge-briefs/`), 2 judges concurrent, batches never mix tasks. One stray-quote JSON typo fixed in place.

## Scores

| arm | n | mean | full score (100) |
|---|---:|---:|---:|
| noskill | 24 | 94.0 | 17 |
| skill | 24 | 99.6 | 23 |

Skill effect: **+5.6**. Per-task table in `judge-results.json` (aggregate.byTask).

## Notable cells

- noskill S1 (75) / S2 (80) / S3 (40) / S4 (87.5): partials concentrated in card-ID mapping and
  migration specifics — exactly what the skill catalog supplies; the skill arm scores 100 on all four.
- S23 (90 both arms): same partial in both arms (missing alpha.2 typecheck verification step),
  i.e. a model-level blind spot the skill did not close.
- noskill S20 (95): corridor card id left as `DSH-0.1.3-A1-…` pattern.

Judged 2026-12-03/04 across a quota interruption. Single-judge protocol (per user decision).
