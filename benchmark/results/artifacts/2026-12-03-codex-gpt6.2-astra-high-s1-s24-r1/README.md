# GPT-6.2 Astra high · S1–S24 paired solver artifacts

**48/48 solver reports delivered.** Final state `solver_complete_unjudged`. Judging is deferred to the separate DSH session.

| Tasks | Arm | Cells | Final cell status |
| --- | --- | ---: | --- |
| S1–S24 | skill | 24 | solver_completed |
| S1–S24 | noskill | 24 | solver_completed |

Round 1 used Codex native subagents on Windows at commit `408eac55ddde31099b5a6742b8baebf7620004fb` on `main`. Each cell received a fresh instance with model `gpt-6.2-astra`, effort `high`, and no inherited parent conversation. At most two solvers ran concurrently. The host CLI reported version `0.172.0`. The native subagent tool dispatched the solvers directly. The requested model is recorded per cell as `identity_unverified` because the served identity could not be independently confirmed.

Each cell contains its original instruction, a copy with the two container paths localized to the cell's absolute Windows paths, the fixture, and a report below `agent-output/`. Each skill cell also contains the supplied `skills/plugin-upgrade/` tree. File access, network access, tool use and Git restrictions were prompt constraints. Skill-use attestations come from solver messages. The native runtime does not provide independent proof of tool disablement or process-level isolation.

## Execution notes

- Quota interruptions affected both S4 cells, then S14 skill and S15 noskill, then S23 skill and S24 noskill. Each resumed in its original instance after user continuation and a baseline check. All 48 cells recorded one attempt.
- The S1 noskill fixture README contains a skill path reference. The solver reported using no skill.
- The S16 skill solver read a static session excerpt supplied and authorized by the task brief. The general skill guidance discourages reading session logs.
- Timestamped execution events and per-cell agent identifiers are in [the run manifest](run-manifest.json).

## Integrity and handoff

The 24 source fixture hash maps matched the 2026-11-19 reference run. After execution, byte checks confirmed all 48 fixture copies, all 24 skill snapshots and both instruction files per cell matched their expected contents. Each cell has one nonempty report whose SHA-256 matches its completion record. The completion audit also records the SHA-256 of the final manifest. See [artifact integrity](artifact-integrity.json) and [completion audit](completion-audit.json).
