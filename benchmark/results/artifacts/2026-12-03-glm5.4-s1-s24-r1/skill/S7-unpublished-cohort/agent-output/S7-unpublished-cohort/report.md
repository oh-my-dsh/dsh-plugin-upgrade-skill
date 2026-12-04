# S7 · Unpublished Cohort — Installation / Type-Baseline Plan (read-only report)

- Mode: **A · inspect** (read-only). Nothing under `fixture/` was modified; no install, build, or network access was performed.
- Fixture identity: `dsh-cohort-bench@0.1.0`, `private: true`, no lockfile, no `peerDependencies`, no source files — only `package.json` (`devDependencies: { "@deepseek-ai/dsh-llm": "^0.1.2-alpha.1" }`) and `README.md` ("npm install gives you the type baseline").
- Registry premise (given by the brief, not re-probed — see §5): `@deepseek-ai/dsh-*` publishes only `0.1.1-rc.1`, `0.1.1-rc.2`, `0.1.2-alpha.2`. `0.1.2-alpha.1` was never published.
- Skill basis: `plugin-upgrade` Mode A + rollup cards R-01, R-04, R-06, R-08, R-09, R-11, precision checklist, `DSH-0.1.3-A1-07`.

## 1. Real consequence of `^0.1.2-alpha.1`

### 1.1 Semver: the install will **not** fail

The caret on a `0.x` minor is a *minor* range: `^0.1.2-alpha.1` ≡ `>=0.1.2-alpha.1 <0.2.0-0`.

node-semver's prerelease rule: a version that carries a prerelease tag only satisfies a range if at least one comparator in the set **has the same `[major, minor, patch]` tuple and itself carries a prerelease**. Here the lower bound `>=0.1.2-alpha.1` has tuple `0.1.2` and a prerelease, so every `0.1.2-<pre>` is a candidate and is then compared by prerelease precedence (`alpha.2 > alpha.1`).

| Published version | Satisfies `^0.1.2-alpha.1`? | Why |
|---|---|---|
| `0.1.1-rc.1` | no | `< 0.1.2-alpha.1` (minor 0.1.1 < 0.1.2) |
| `0.1.1-rc.2` | no | same |
| `0.1.2-alpha.2` | **yes** | same tuple `0.1.2`, comparator has prerelease, `alpha.2 > alpha.1`, `< 0.2.0-0` |

Therefore a fresh `npm install` / `pnpm install` resolves **`@deepseek-ai/dsh-llm@0.1.2-alpha.2`** — the highest (and only) matching version. No `ETARGET` / `No matching version found`. There is no `includePrerelease` subtlety: the comparator itself is a prerelease, which is exactly the case where prereleases are admitted without that flag.

Contrast — the ways this *would* fail (the common misdiagnoses):

- `^0.1.2` or `~0.1.2` (no prerelease on the comparator): `0.1.2-alpha.2` is **excluded** → install fails with `ETARGET`. The prerelease suffix in the fixture's range is what prevents the failure.
- `^0.1.0-rc.8` or `>=0.1.0` (old floor, different tuple): `0.1.2-alpha.2` is excluded by the same rule — rollup **R-08 item 3** (install-time peer warning/refusal).
- `latest` dist-tag: `@deepseek-ai/dsh-*` sub-packages keep `latest` on older lines (rollup header note), so a *bare* `npm i @deepseek-ai/dsh-llm` would downgrade; the explicit range in the fixture avoids that trap.

### 1.2 What actually goes wrong (the real damage)

1. **The README claim is off by one prerelease, silently.** The declared baseline is alpha.1; the installed baseline is alpha.2. Nobody who ran `npm install` ever compiled against alpha.1 types, because they could not. The declaration is documentation drift, not an install blocker.
2. **The type baseline floats.** The range admits every future `0.1.2-<pre>` (`alpha.3`, `alpha.4`, `alpha.5`, `rc.1`) and the `0.1.2` final; it stops at `<0.2.0-0`. Each fresh install on a new machine or CI runner can land on a different `dsh-llm` without any manifest change. Without a lockfile (the fixture has none), **two installs of the same commit are not guaranteed the same types**.
3. **alpha.1 → alpha.2 has a real type-surface delta (rollup R-11).** Export drift that bites code written against alpha.1 `dsh-llm` types: `deepFreeze`, `assertNever` moved to `@deepseek-ai/dsh-util-values`; `JsonValue`/`isJsonValue`/`snapshotJsonValue` moved to `dsh-util-values` (`dsh-tools` re-export gone); `LlmModelDiscoveryError` replaced by `RemoteError<'llm/model-discovery-rejected'>`. A developer who *did* obtain alpha.1 types from the git tag (the only way) will see compile breaks after `npm install` that are not caused by their own code.
4. **Only `dsh-llm` is declared; cohort coherence is unverified.** `dsh-llm@alpha.2` has its own `@deepseek-ai/*` peers. Installing one package from the cohort does not prove the rest of the tree is alpha.2 (R-01 verification: `pnpm list --depth 0 | grep @deepseek-ai` must be uniform). Peer warnings from `dsh-llm`'s own peer floors are possible (unconfirmed — its manifest was not inspected).
5. **It is a `devDependency` with no `peerDependencies`.** `inject-lint.mjs` (read-only run on the fixture) reports `verdict: FIX-REQUIRED`, `cordisOk: false`, `cordisPeer: null` — there is no `@deepseek-ai/cordis ^4.0.1` peer at all. For a *type-baseline-only* package that is tolerable; for a plugin that is going to be mounted in a profile it is incomplete (precision checklist: "peers are a superset of inject").

Summary: **install succeeds, resolves alpha.2, and the project has an unpinned, drifting, mis-documented type baseline — not a 404.**

## 2. Installation / type-baseline plan

Ordered by recommendation. All write steps require the maintainer's confirmation (SKILL.md safety boundary) and belong in a dedicated branch.

### Path A — Pin the baseline to what npm actually gives (recommended)

Target: the type baseline *is* `0.1.2-alpha.2`, stated honestly and reproducibly.

1. `package.json`: rewrite the floor explicitly to the cohort you resolve (R-08 recipe; the disappearing "Issues with peer dependencies" warning is the landed signal). Choose one of:
   - `^0.1.2-alpha.2` — stays inside the `0.1.2` cohort, still floats across later `0.1.2` prereleases, **lockfile required** for reproducibility;
   - exact `0.1.2-alpha.2` — fully pinned; best for a benchmark fixture whose README promises "the" baseline.
2. Commit the lockfile (`pnpm-lock.yaml` / `package-lock.json`). This is what turns "npm install gives you the type baseline" into a true statement: `npm ci` / `pnpm install --frozen-lockfile` then yields the same types everywhere.
3. README: replace the claim with the verified fact: "type baseline = `@deepseek-ai/dsh-llm@0.1.2-alpha.2` (alpha.1 was never published; `^0.1.2-alpha.1` resolves to alpha.2)."
4. If the plugin will ever be mounted, add cohort-coherent `peerDependencies` (at minimum `@deepseek-ai/cordis ^4.0.1` and every `@deepseek-ai/dsh-*` whose types are touched) per the precision checklist; re-run `inject-lint.mjs` until `cordisOk: true`.
5. If alpha.2 types break code written against the alpha.1 git tag, apply the R-11 moves (`dsh-util-values` as a direct dependency for `deepFreeze`/`assertNever`/`JsonValue`; `RemoteError<'llm/model-discovery-rejected'>` instead of `LlmModelDiscoveryError`).

- Tradeoffs: zero build infrastructure; registry-only; CI stays simple. Gives up the alpha.1 baseline (which is a phantom anyway).
- Exit path: when `0.1.2` final ships, widen to `^0.1.2` (or keep exact) and regenerate the lockfile in a one-line PR; the rollup's "Pending confirmation" section requires re-verifying the 0.1.2 cards at that point.
- Validation: `npm ci` succeeds; `pnpm list --depth 0 | grep @deepseek-ai` shows only `0.1.2-alpha.2`; `tsc --noEmit` green against the locked types; `npm view @deepseek-ai/dsh-llm dist-tags` confirms `alpha` ≥ alpha.2 (R-08 verification).

### Path B — Really need alpha.1 types: build the unpublished cohort from the tag (R-01)

Only if there is a hard reason the baseline must be alpha.1 (e.g. reproducing a bug fixed in alpha.2).

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git /tmp/dsh-build
cd /tmp/dsh-build && git checkout dsh-v0.1.2-alpha.1
pnpm install && pnpm run build
mkdir -p ~/.dsh-cohorts/0.1.2-alpha.1
pnpm -r exec pnpm pack --pack-destination ~/.dsh-cohorts/0.1.2-alpha.1
```

Then keep the range `^0.1.2-alpha.1` in the manifest and pin via `overrides` → `file:` tarballs for every cohort package actually consumed (record exact names first; do not 404 the whole cohort wholesale).

- Tradeoffs: heavy (full monorepo build per cohort); machine-dependent absolute paths land in the frozen lockfile (R-04) → CI needs a tarball-store materialisation script + cache; publishing the plugin in this state ships unresolvable ranges (irreversible for that version) → gate with `NPM_PUBLISH_ENABLED`; pnpm `11.9.0` reportedly bypasses `file:` overrides with third-party peers — pin `packageManager: pnpm@11.24.0` (**unconfirmed**, single field report).
- Exit path: delete the `overrides` block once the cohort you want is on npm; resolution falls back to the registry (R-01).
- Validation: R-04 clean-runner `--frozen-lockfile`; tag rehearsal produces no publish; R-01 `pnpm list` uniformity.

### Path C — Verify-only lane: install a published version, type-check against the alpha.1 tag source

The dsh-TUI #622/#647 pattern cited in R-01: keep the *install* baseline on a published version; in CI check out the upstream tag and run `tsc --noEmit` with the `paths` mapping from the tag's `tsconfig.base.json` pointing at its sources. This proves the alpha.1 type surface without any tarball. Runtime is verified separately.

- Tradeoffs: no local alpha.1 IntelliSense; CI-only guarantee; depends on the tag's internal tsconfig layout staying stable.
- Exit path: drop the lane when the cohort is published.

### Path D — Old-host compatibility line: `^0.1.1-rc.2`

If the plugin must also load on an rc.2 host (R-02 cross-cohort coexistence), keep a published `0.1.1-rc.2` install line and make cohort-specific surfaces runtime-probed rather than hard-injected. This does not fix the README claim; it is a separate compatibility decision.

### Path E — Runtime verification of the chosen baseline (after A/B/C)

- `link:` the plugin into a scratch profile (`dependencies: { "<plugin>": "link:<abs path>" }`, R-09), start a **separate** staging instance (`dsh --profile <name> --port 30xx`, with an explicit timeout), never the production one.
- If the host cohort you need is itself unpublished (e.g. `0.1.3-alpha.1`), use the source-launch recipe `DSH-0.1.3-A1-07`: `git fetch <tag>` → clean build → `pnpm dsh web`, keep the global npm host as rollback; `-V` must print the tag version.
- Use `verify-runtime.mjs` only inside a throwaway container (it is not read-only).

### Decision table

| Path | Install fails? | Baseline | Reproducible | CI cost | When to choose |
|---|---|---|---|---|---|
| status quo `^0.1.2-alpha.1`, no lock | no → alpha.2 | drifting alpha.2+ | no | none | never (undocumented drift) |
| A `^0.1.2-alpha.2` + lockfile | no | alpha.2 | yes (via lock) | low | **default** |
| A' exact `0.1.2-alpha.2` | no | alpha.2 | yes | lowest | benchmark/fixture repos |
| B tag build + `file:` overrides | n/a | alpha.1 (real) | yes, with R-04 work | high | need alpha.1 specifically |
| C verify-only tag lane | no | alpha.2 install, alpha.1 CI types | yes | medium | want proof w/o tarballs |
| D `^0.1.1-rc.2` | no | rc.2 | yes | low | must run on old hosts |

## 3. Validation layers for the chosen path (SKILL.md "Validation and reporting")

0. Baseline (R-06): before any edit, in the repository's own dependency state, run the mechanical suite and record failure fingerprints — the fixture defines no scripts, so the baseline is "no build/test defined" (record that explicitly).
1. Dependency resolution: `pnpm list --depth 0 | grep @deepseek-ai` uniform; full lockfile scan for any non-cohort `@deepseek-ai/*` and for `dsh-client-runtime` (removed rc.2→alpha.1).
2. Static: `tsc --noEmit` (optionally `skipLibCheck: false` if a selector turns `any`, then declare the declaration-owning packages directly).
3. Channel pitfalls (R-08): official registry (`npm_config_registry=https://registry.npmjs.org`); pnpm 11 `minimumReleaseAgeExclude: ['@deepseek-ai/*', <plugin>]` per scope rather than `minimumReleaseAge: 0`; explicit cohort floor to remove peer warnings.
4. Runtime (only if the plugin is mounted): cold boot with timeout; one message → tool → response round; no `missed the module table`, no `service-unavailable` loop, no `pending` entry.

## 4. Rollback

- Record: current `package.json` hash (fixture unchanged), absence of a lockfile, resolved version before the change.
- Restore only `package.json`, the new lockfile, and README; no other paths are owned by this task.
- For Path B additionally remove the `overrides` block and the CI store script; tarball-store directories under `~/.dsh-cohorts/` are outside Git — delete manually.

## 5. Unconfirmed

- Current registry state (versions, dist-tags) — taken from the brief; no `npm view` was run (no network).
- The exact resolved version on a real install (`0.1.2-alpha.2` is derived from node-semver rules, not observed).
- `@deepseek-ai/dsh-llm@0.1.2-alpha.2`'s own `peerDependencies` and whether installing it alone emits peer warnings.
- Whether pnpm's `minimumReleaseAge` would refuse `alpha.2` (depends on its publish date relative to install time; published ≥ 2026-08-31 per the rollup, so likely not).
- R-01's pnpm `11.9.0` override-bypass report (single field report, not reproduced).
- Whether the git tag `dsh-v0.1.2-alpha.1` exists and builds cleanly (not fetched).

## 6. Skill files actually read

- `skills/plugin-upgrade/SKILL.md`
- `skills/plugin-upgrade/references/rollup-0.1.2.md` (header, card index, R-01 … R-13, layered validation checklist, rollback, pending confirmation)
- `skills/plugin-upgrade/references/troubleshooting.md`
- `skills/plugin-upgrade/references/precision-checklist.md`
- `skills/plugin-upgrade/references/v0.1.3-alpha.1.md` (lines 281–340: `DSH-0.1.3-A1-07`/`A1-08`, validation record, corridor status)
- `skills/plugin-upgrade/scripts/README.md`
- Executed read-only: `skills/plugin-upgrade/scripts/inject-lint.mjs <fixture>` → `verdict: FIX-REQUIRED`, `cordisPeer: null`, `cordisOk: false`, no runtime residue.

Not read: the per-edge version cards other than the excerpt above, `pre-flight.md`, `host-plane-probes.md`, `api-migration-0.1.2-alpha.2.md`, examples, evals.
