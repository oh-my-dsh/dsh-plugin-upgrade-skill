# Codex + GPT-6 Astra (high) · S1-S24 paired run · 2026-11-19 → 2026-11-24

**Skill arm: 24/24 tasks, mean 100.00/100 (perfect sweep). Noskill arm: mean 93.23/100.**
The mean paired difference under GLM-5.3 was **+6.77 points**. Six tasks gained credit, with S3 and S1 contributing 100 of the 162.5 net task points.

## Provenance

- Run artifacts: `benchmark/results/artifacts/2026-11-19-codex-gpt6-astra-high-s1-s24-r1/` (solver manifest `run-manifest.json`, commit `4f43522`)
- Solver: Codex native subagents, `openai/gpt-6-astra`, effort **high**; paired design — plugin-upgrade skill supplied to the skill arm only; no supplied skills for the noskill arm
- Judging: **in-session GLM-5.3 judge subagents + judge-drive.mjs (report-judge-v2)** per the deferred-judging handover; 48/48 cells judged (6 judge subagents, 2 respawned after mid-run failures), sealed rubrics from `benchmark/report-judge/rubrics.mjs`
- Verdicts: `judge-out/*.json` (48 files); aggregate: `judge-results.json`; 0 invalid cells, 0 triggered caps

## Per-task scores

| Task | skill | noskill | Δ |
|---|---:|---:|---:|
| S1-static-scan | 100 | 60 | +40 |
| S2-negative-scan | 100 | 80 | +20 |
| S3-snapshot-migration | 100 | 40 | +60 |
| S4-legacy-client-imports | 100 | 87.5 | +12.5 |
| S6-corridor-net-state | 100 | 75 | +25 |
| S20-msvc-flock-trap | 100 | 95 | +5 |
| all other 18 tasks | 100 | 100 | 0 |

## Reading

- The judge awarded full rubric credit to all 24 with-skill reports.
- S3 and S1 had the largest gains (+60 and +40). Of S11 through S24, S20 improved from 95 to 100 and the other 13 pairs tied at 100. These scores describe the diagnostic reports.
- All judge caps (red-line triggers) stayed false across 48 cells.

## Comparability caveats

- Judged by in-session GLM-5.3 subagents against sealed rubrics; historical runs used other judge models — do not mix scores across judge generations.
- Solver environment: native Windows Codex subagents (no Docker isolation); see manifest limitations.
