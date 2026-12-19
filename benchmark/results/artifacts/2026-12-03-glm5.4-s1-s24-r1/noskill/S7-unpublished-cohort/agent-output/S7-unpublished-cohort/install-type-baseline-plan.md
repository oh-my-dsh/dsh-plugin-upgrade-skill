# S7 · Unpublished Cohort — Installation / Type-Baseline Plan

Fixture: `fixture/package.json` (`dsh-cohort-bench@0.1.0`, `private: true`, `devDependencies: { "@deepseek-ai/dsh-llm": "^0.1.2-alpha.1" }`) and `fixture/README.md` ("npm install gives you the type baseline").
No lockfile, no `tsconfig.json`, no `src/` in the fixture. Read-only analysis; no install was run.

## 1. Real consequence of `^0.1.2-alpha.1`

### Semver semantics (verified locally with npm 11's bundled `semver`)

- Caret on a `0.x` prerelease desugars to `>=0.1.2-alpha.1 <0.2.0-0` (not `<0.1.3-0`: caret allows minor changes when the major is `0` and the minor is non-zero).
- npm's prerelease rule: a version with a prerelease tag satisfies a comparator only if **at least one comparator in the range has the same `[major, minor, patch]` tuple and also carries a prerelease**. Here the lower bound `0.1.2-alpha.1` provides that tuple.
- Evaluated against the published set given in the brief:

| version | in `^0.1.2-alpha.1` | reason |
|---|---|---|
| 0.1.1-rc.1 | no | below lower bound |
| 0.1.1-rc.2 | no | below lower bound |
| 0.1.2-alpha.1 | (yes, but unpublished) | — |
| 0.1.2-alpha.2 | **yes** | same tuple `0.1.2`, prerelease allowed |
| 0.1.2 (stable, if published later) | yes | stable versions carry no prerelease tag |
| 0.1.3-alpha.0 (if published later) | no | different tuple + prerelease, no comparator on `0.1.3` |
| 0.2.0 | no | above `<0.2.0-0` |

### Answer: install will NOT fail

- Because the range is a caret range and not an exact pin, the resolver picks the highest satisfying published version: **`@deepseek-ai/dsh-llm@0.1.2-alpha.2`**. There is no `ETARGET` / `No matching version found` error. The declaration is "wrong" only in the sense that its named version does not exist, not in the sense that it is unsatisfiable.
- The error would only appear if the spec were the exact `0.1.2-alpha.1` (an exact pin is the failing case; `~0.1.2-alpha.1` would also admit alpha.2), or if `0.1.2-alpha.2` had never been published either.
- With no lockfile in the fixture, resolution floats: any later `0.1.2-alpha.N`, `0.1.2-beta.N`, `0.1.2-rc.N`, or stable `0.1.x` (x >= 2) will be picked up silently on the next clean install. `0.1.3-alpha.0` would not (prerelease on a new tuple), `0.1.3` stable would.

### Consequence for the "type baseline"

- The baseline the author thought they were testing (`alpha.1`) is not what `npm install` delivers; the project compiles against **alpha.2** types. Any API difference between alpha.1 and alpha.2 (added/removed exports, changed signatures) is invisible to the declaration and only shows up as `tsc` errors or, worse, silent type drift.
- README's "npm install gives you the type baseline" is misleading in three ways: (a) it does not say which version, (b) there is no lockfile so the version is not reproducible, (c) the named version does not exist. Unconfirmed: whether alpha.1 → alpha.2 actually changed any API used by this plugin — the fixture has no source to typecheck against, and no network access to inspect the published tarballs.

## 2. Installation / type-baseline plan

Order of preference: A → B → C. All paths assume the registry state given in the brief (`0.1.1-rc.1`, `0.1.1-rc.2`, `0.1.2-alpha.2` only).

### Path A (recommended): pin the real baseline and make it reproducible

1. Change the devDependency to the exact published version: `"@deepseek-ai/dsh-llm": "0.1.2-alpha.2"` (no caret). An exact spec fails loudly (`ETARGET`) if that version is ever unpublished or missing from a mirror, which is the correct behaviour for a baseline.
2. Commit the lockfile (`package-lock.json` / `pnpm-lock.yaml`) so the baseline is reproducible. `private: true` is fine; lockfiles are still honored.
3. Update README to: "The type baseline is `@deepseek-ai/dsh-llm@0.1.2-alpha.2`, pinned in `package.json` and the lockfile; `npm ci` reproduces it."
4. Verify: `npm view @deepseek-ai/dsh-llm versions --json` (confirm alpha.2 present), `npm ci`, `tsc --noEmit`, `npm ls @deepseek-ai/dsh-llm`.
- Tradeoff: you explicitly adopt alpha.2 (the version you have in fact been testing against). If alpha.2 differs from alpha.1 in a way you rely on, you find out now, at typecheck time, rather than later.
- Exit path: when `0.1.2-alpha.3`/beta/stable ships and you want it, bump the exact pin deliberately (and the README). Nothing moves without a diff.

### Path B: keep the caret, but lock and document it

1. Keep `^0.1.2-alpha.1`, or — more honestly — write `^0.1.2-alpha.2`: same resolved set, and it names a version that exists, so the README quote matches `package.json`.
2. Commit the lockfile and run installs with `npm ci`.
3. README: "`npm ci` installs the lockfile's `@deepseek-ai/dsh-llm` (currently `0.1.2-alpha.2`). The caret range is `>=0.1.2-alpha.2 <0.2.0-0`; a clean unpinned install may pick a newer `0.1.x`."
- Tradeoff: range stays future-tolerant and the fix is a one-character edit; but the range still admits silent drift on lockfile refresh (`npm update`), and the "baseline" concept relies entirely on the lockfile being present.
- Exit path: `npm update @deepseek-ai/dsh-llm` to move to the newest matching version on purpose; or switch to Path A once the API stabilizes.

### Path C: fall back to the rc line

1. If alpha.2's API is unacceptable for this cohort (e.g. the plugin targets the rc API), use `"@deepseek-ai/dsh-llm": "0.1.1-rc.2"` (exact) or `^0.1.1-rc.2`.
2. Note: `^0.1.1-rc.2` desugars to `>=0.1.1-rc.2 <0.2.0-0`; by the prerelease rule, `0.1.2-alpha.2` does **not** satisfy it (different tuple with a prerelease), so a clean install resolves to `0.1.1-rc.2` today — but a future stable `0.1.2` *would* match. Prefer the exact pin.
- Tradeoff: you lose whatever alpha.2 added; rc.2 is older than the version the README implicitly promises. Only choose this if typecheck against alpha.2 fails and the cohort must stay on rc.
- Exit path: move to Path A when alpha stabilizes.

### Path D (only if nothing on npm matches the cohort's expected API): local type baseline

Point the devDependency at a local/vendored copy (`"@deepseek-ai/dsh-llm": "file:../vendored/dsh-llm"`) or use tsconfig `paths` to a source checkout, and say so in the README.
- Tradeoff: not reproducible for anyone without that checkout; it hides the npm reality rather than fixing it. Unconfirmed: whether the evaluation environment provides any such checkout (none is mounted in the fixture).

### What NOT to do

- Do not leave `^0.1.2-alpha.1` and "fix" it only in the README: the declaration still names a non-existent version and the resolution still floats.
- Do not add `overrides` to force resolution without changing the declared range — the declared range is the problem.
- Do not run `npm install` inside the fixture; the fixture must remain unchanged relative to git HEAD. Rehearse in a scratch copy under `agent-output/`.

## 3. Unconfirmed items

- Actual contents of the npm registry (version list taken from the brief; no network access in this task). Verify with `npm view @deepseek-ai/dsh-llm versions --json`.
- API/type differences between `0.1.2-alpha.1` (never published, so unknowable from npm) and `0.1.2-alpha.2`; and whether the plugin's code compiles against alpha.2 (fixture has no source).
- pnpm / yarn resolution: both use the same npm-semver algorithm (pnpm 11.7.0 and npm 11.19.1 are present locally) but this was reasoned, not executed; run `pnpm install --lockfile-only` in a scratch copy to confirm.
- Whether a `0.1.2-alpha.1` tag exists as a git tag / dist-tag in the DSH repository (out of scope; repository access not permitted).

## Appendix · local verification commands run (read-only)

- `node -v` → v24.22.3; `npm -v` → 11.19.1; `pnpm -v` → 11.7.0.
- `semver@2.0.0` (bundled with npm): `satisfies('0.1.2-alpha.2', '^0.1.2-alpha.1')` → `true`; `satisfies('0.1.1-rc.2', '^0.1.2-alpha.1')` → `false`; `new Range('^0.1.2-alpha.1').range` → `>=0.1.2-alpha.1 <0.2.0-0`; `satisfies('0.1.2-alpha.2', '^0.1.1-rc.2')` → `false` (Path C claim).
