# Migration hygiene · version-independent toolchain pitfalls

> First-hand record from a batch migration of 6 real plugins (rc.1 → 0.1.2-alpha.1, see [example 06](../examples/06-real-world-batch-migration.md)), plus one community-reported profile-overlay incident (§6). None of these pitfalls belongs to a version card — any of them can cost a migrator half an hour or more on any corridor segment.

## 1. Incremental tsbuildinfo false positives

Symptom: after editing source, typecheck reports old errors unrelated to the change (e.g. TS2305), or the oxc/rolldown build reports a `MISSING_EXPORT`-class missing export (that is a build-cache false positive, not a tsc error), or the incremental check passes outright and the real error chain only surfaces after a clean.

Fix: always run `pnpm run clean` before build during migration validation. On a suspicious TS2305/TS2614-class missing export, clean first to rule out the cache, then grep the real references (see the [A1-21 field note](v0.1.2-alpha.1.md)).

## 2. The oxc / vite parser is stricter than tsc

Symptom: tsc passes, but the build reports a "Did you mean {'>'}"-class parse error. Known triggers: unclosed JSX tags, arrow functions inside multi-line ternary expressions.

Fix: rewrite the expression as the parser suggests — precompute a variable, split the statement. Do not work around it, and do not treat a passing tsc as sufficient.

## 3. Which plane a change takes effect in: client hard refresh vs host restart

Symptom: after changing code, a browser refresh shows no change, or the host still behaves like the old version.

Rule: a change landing in `lib/client.js` (client half) takes effect on a browser hard refresh; a change landing in `lib/index.js` (host half) requires restarting dsh. This corresponds to the plane view in [host-plane-probes.md](host-plane-probes.md): decide the plugin shape and where the change lands first, then pick the validation action. Package swaps follow the same rule: replacing files under `~/.dsh/profiles/<profile>/node_modules/@deepseek-ai/*` needs a host restart before the new copy is live — see §6.

## 4. pnpm blocks dependency build scripts (default since 10.0)

Symptom: installing the plugin in a fresh environment fails with a build rejection such as node-pty.

Fix: run `pnpm approve-builds --all` in the profile directory. Plugin READMEs should state this step explicitly.

## 5. readonly and as-in-JSX in test code

Symptom: after migration, test files fail to compile while the source typechecks clean.

Known triggers: fields such as `dispose` on the fiber become readonly (tests can no longer assign mocks — switch to indirect observation); `as` assertions in test files are unsupported on the JSX parsing path (pre-narrow into a variable instead).

## 6. Profile overlay packages can shadow the main install after a host upgrade

Symptom: after upgrading DSH, one flow — the recorded case is a scheduled automation — dies immediately on every trigger with `format v4 message requires a producer-owned source kind`, while unrelated flows on the same host stay healthy. Restarting the host alone does not clear it, because the stale files are still there.

Cause: the profile overlay at `~/.dsh/profiles/<profile>/node_modules/@deepseek-ai/*` still holds a package from before the upgrade; resolution prefers the profile-local copy over the main install, so the host loads an old producer whose frames fail the new session write surface's v4 validation. In the recorded report an old `@deepseek-ai/dsh-schedule` had an mtime frozen at the pre-upgrade date — the upgrade had refreshed only the main installation.

Fix:

1. List every package under `~/.dsh/profiles/*/node_modules/@deepseek-ai/*` and compare its `package.json` version and directory mtime with the main install; also record the path actually resolved. Equal version strings alone do not prove equal content — copied or built trees can differ.
2. Replace a stale copy with the target-cohort build, or move the stale directory aside so resolution falls back to the main install; confirm the resolved path and version changed. Do not wipe whole profiles or `node_modules` trees.
3. Restart the host through its normal lifecycle. A file swap without a reload leaves the in-memory projections on the old package and the symptom returns; a browser refresh is not a host restart.
4. Exercise the affected flow and read back the persisted result or session. An `accepted` response does not prove the write landed — accepted ≠ persisted.

Source: community report [#263](https://github.com/oh-my-dsh/dsh-plugin-upgrade-skill/issues/263) (2026-09-29, DSH 0.1.7-rc.2): repeated per-trigger session deaths, traced by package-by-package comparison to a stale overlay `@deepseek-ai/dsh-schedule`; service recovered only after refreshing the package and restarting the host, then passed several rounds of read-back verification. This is a community diagnosis, not an independent reproduction here. The release-track checklist is [profile-dependency-management §12](https://github.com/oh-my-dsh/dsh-plugin-upgrade-skill/blob/main/skills/plugin-release/references/profile-dependency-management.md#12-profile-local-packages-can-survive-a-host-upgrade).

## Validation discipline

Run the full chain for every migration change: `pnpm run clean && pnpm run build && pnpm run typecheck && pnpm run test`, then boot for real (`dsh --profile web` + hard refresh; restart when the host half changed). Conclusions from incremental checks alone are not trustworthy — see item 1.
