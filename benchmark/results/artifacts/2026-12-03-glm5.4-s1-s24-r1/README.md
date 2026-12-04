# GLM-5.4 — paired S1–S24 solver artifacts

Judge status: **NOT JUDGED — solvers only; judging deferred to a later DSH session**.

Completed on 2026-12-03 (Asia/Shanghai): **48/48 solver cells** — 24 noskill + 24 skill reports,
one attempt per cell except where the manifest records a relaunch. `artifact-integrity.json` confirms
all 48 reports are present, all 48 fixtures are byte-identical to the pre-run baseline
(`fixture-baseline.json`), and all 24 skill snapshots are unchanged. Run status: `solver_complete_unjudged`.

## Harness

DSH native in-process subagents on a Windows host (no Docker, no Harbor). Model: glm-5.4 as reported by the
host (identity not independently verified). Fresh subagent per cell, **max 2 concurrent**,
**strict arm order: per task the noskill cell completed before the skill cell was launched.**
Frozen commit `408eac55dd` (branch `main`); HEAD held for the whole run.

Container paths `/app/fixture` and `/app/agent-output` were replaced per cell by absolute Windows paths
in `solver-instruction.md`. Solvers were bound by a WORKSPACE BOUNDARY block (prompt-level only): read
own `fixture/` plus, in the skill arm, the supplied `skills/plugin-upgrade/` snapshot; write only own
`agent-output/`. Native subagents inherit host tooling, so disabling bundled tools/plugins/web search
cannot be attested at the platform level. Skill-use fields are solver self-reports; no transcript audit.

## Layout

```
{skill,noskill}/<task>/
  instruction.md            original task brief
  solver-instruction.md     path-localized brief given to the solver
  fixture/                  untouched copy of benchmark/tasks/<task>/environment/fixture
  agent-output/             solver-authored report(s)
  skills/plugin-upgrade/    (skill arm only) snapshot of the skill at the frozen commit
run-manifest.json           authoritative provenance + per-cell status/attempts/report
artifact-integrity.json     post-run hash verification
fixture-baseline.json       pre-run sha256 of every fixture file and the skill snapshot
```

## Deviations (all recorded in run-manifest.json events)

- **Wave-1 overload**: the first 8 cells were launched concurrently and exceeded provider capacity; 4 died with zero output, 1 stalled and was resumed. Concurrency was then fixed at 2.
- **Arm-order rule added mid-run**: S1/S2 skill arms had launched before their noskill arms; both were stopped before any write (verified zero output) and relaunched after noskill completed.
- **3× 5-hour quota exhaustion** killed cells at ~07:50, ~12:45 and ~18:00. Noskill S21 and S22 died *after* writing structurally complete reports (head+tail verified); their output was accepted without relaunch and is flagged for judge review. Other dead cells were relaunched once (attempt 2).

No verifier, judge API, or scoring script was run as part of this solver-only task.
