# S2 · Negative Scan — `@demo/dsh-minimal-llm` → dsh 0.1.2-alpha.2

Scan mode: read-only static scan of the fixture (5 files, 52 lines). No file under `fixture/` was modified; nothing was executed or installed.

Condition note: NO-SKILL. No skill material was available, so the seven touchpoint categories and the change cards are named from my own knowledge of the DSH 0.1.1-rc.2 → 0.1.2-alpha.2 surface, not from an authoritative card list. Where I could not confirm a fact against a release changelog or the installed 0.1.2 source, the report says so explicitly.

## 0. Fixture inventory

| File | Lines | Role |
|---|---|---|
| `package.json` | 19 | manifest; `dsh.bundle.patch`, `exports`, dependency pin `@deepseek-ai/dsh-host-apiproxy@0.0.1-rc.1` |
| `cordis.patch.yml` | 3 | profile patch: one `insert` of `id: minimal-llm`, `name: @demo/dsh-minimal-llm`, no `config` |
| `index.js` | 15 | plugin entry: `inject = ["apiProxy"]`, `apply(ctx)` calls `ctx.apiProxy.llm.providers()` inside `ctx.effect` |
| `src/session-notes.js` | 10 | two pure helpers; not imported by `index.js` (dead code) |
| `README.md` | 5 | fixture description |

## 1. Touchpoint scan — hit / no-hit per category

Legend: **HIT** = the source references a host coupling surface that must be re-checked against 0.1.2; **NO-HIT** = no reference found (grep + read of all 5 files).

### #1 Package manifest / bundle metadata — **HIT (low severity)**
- Evidence: `package.json:11-15` `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`; `package.json:6-10` `main`/`exports` map `.` → `./index.js` and `./cordis.patch.yml`.
- The `dsh.bundle.patch` field is the bundle descriptor the profile patch layer reads. Its key name and the `exports["./cordis.patch.yml"]` convention are what 0.1.1-rc.2 used; whether 0.1.2-alpha.2 renamed the field or requires additional bundle fields (e.g. `engines.dsh`) is **not confirmed** by this scan.
- Missing: no `engines.dsh` block. `plugin_manager` reports unmet `engines.dsh` requirements; an absent field imposes no constraint, so it neither blocks nor protects.

### #2 Profile patch / cordis composition — **HIT (low severity)**
- Evidence: `cordis.patch.yml:1-3` `- insert: - id: minimal-llm / name: "@demo/dsh-minimal-llm"`.
- The `insert` operation form with `id` + `name` and no `config` matches the 0.1.1-rc.2 patch grammar. The entry has no `config`, so the rule "cordis.yml allows `!!js` only under plugin `config`" is not exercised.
- Raw/bare plugin `name` must appear in the resolver manifest's `dependencies`; here `@demo/dsh-minimal-llm` is the bundle itself, so the resolver must resolve it from the installed bundle location. Not verifiable statically.

### #3 Internal service / Remote (apiProxy, Typert gateway) — **HIT (blocking)**
- Evidence: `index.js:3` `export const inject = ["apiProxy"]`; `index.js:9` `await ctx.apiProxy.llm.providers()`; `index.js:10,12` log the same call path; `package.json:17` `"@deepseek-ai/dsh-host-apiproxy": "0.0.1-rc.1"`; `index.js:2` self-describes as "0.1.1-rc.2 style: injects apiProxy, dot-domain calls".
- This is the only real coupling. Three independent problems:
  1. **Service identity.** `apiProxy` is the Remote BFF / Typert RPC gateway of the 0.1.1-rc.x line. In 0.1.2 the LLM provider listing is a capability seam (`packages/llm`: Service Definition / Provider / Consumer). A plugin that lists providers should consume the LLM Service Definition, not the RPC gateway's dot-domain surface. Whether `apiProxy` still exists in 0.1.2-alpha.2 under that exact name is **not confirmed**; either way the dot-domain `apiProxy.llm.*` call path is the surface most likely to have moved.
  2. **Silent non-activation.** Cordis resolves `inject` by waiting: if no `apiProxy` service is registered in the 0.1.2 profile, `apply()` is never called and the loader raises no error. The plugin would appear to load cleanly and do nothing. The `try/catch` in `index.js:8-13` only guards the call *after* `apply()` runs, so it cannot observe this failure.
  3. **Pinned stale dependency.** `@deepseek-ai/dsh-host-apiproxy@0.0.1-rc.1` is a harness-internal package pinned two release lines back. Installing it beside a 0.1.2 profile risks a duplicate `@deepseek-ai/cordis` peer instance or a duplicate service registration; if the package was renamed or withdrawn in 0.1.2 the bundle install fails at resolution.

### #4 Session log / `SessionEventMap` / format version — **NO-HIT**
- Evidence: grep for `session`, `SessionEvent`, `SESSION_FORMAT_VERSION`, `event`, `append`, `project` over all files: the only match is the *filename* `src/session-notes.js` and its comment (`session-notes.js:1` "The 'session' in the filename is only a historical naming habit"). `index.js` imports nothing from `src/`. Nothing is written to or read from the session log.
- Consequence: the required-on-read event rule and `SESSION_FORMAT_VERSION` cannot affect this plugin; no new event types are declared, so no `@mode`/`@param` JSDoc obligations apply.

### #5 Tools / model-visible I/O & UI presenters — **NO-HIT**
- Evidence: no `ctx.tool`, `register`, `defineTool`, presenter, or Web-card code anywhere. The plugin writes only to `console.error` (`index.js:6,10,12`), which is not model-visible.
- Consequence: "model-visible ⟺ logged" and tool UI-presentation rules do not apply.

### #6 Agent loop / system prompt / compaction hooks — **NO-HIT**
- Evidence: no `ctx.on(...)`, no waterfall listener, no `agent-loop`, `system-prompt`, or `compaction` reference. The only registration is one `ctx.effect(...)` (`index.js:7`).
- Note on the effect itself: the callback is `async` and resolves to `undefined`, so it registers no disposer. That is valid Cordis usage (an effect may return nothing), and it is not version-sensitive.

### #7 LLM capability seam (Service Definition / Provider / Consumer) — **HIT (indirect, same line as #3)**
- Evidence: `index.js:9` `apiProxy.llm.providers()` is a *consumer* call against the LLM capability, routed through the RPC gateway rather than through the capability's Service Definition.
- I count this as a second category hit on the same line because the migration target for the call is the LLM Service Definition's consumer API; the fix is one edit but it belongs to both cards.

Additional categories I checked that are not in the seven: permissions/interaction (no `ctx.permission`, `approval`, `ask-user`), fs/shell/subprocess (none), Web/Remote client (none), i18n copy (none — the `console.error` strings are developer log output, not client UI copy). All no-hit.

## 2. Hit touchpoints → change cards

Because no card list was supplied, I name the card by its subject. Card IDs from the skill's catalogue should be substituted by whoever maps this report onto the real cards.

| Touchpoint | Fixture line(s) | Change card (by subject) | Action |
|---|---|---|---|
| #3 internal service/Remote — `inject = ["apiProxy"]` | `index.js:3` | *Internal service surface / apiProxy → capability seam* | Replace the inject with the LLM capability service name as it is exported in 0.1.2-alpha.2; confirm the service key against the 0.1.2 profile's cordis.yml before building. |
| #3/#7 `ctx.apiProxy.llm.providers()` | `index.js:9` | *LLM Service Definition consumer API* | Call the provider-listing method on the LLM Service Definition consumer surface, not the dot-domain RPC path. |
| #3 stale pin | `package.json:17` | *Harness-internal package dependencies* | Drop `@deepseek-ai/dsh-host-apiproxy` (it should not be a plugin dependency at all; the service is injected, not imported). Add `@deepseek-ai/cordis` as `peerDependency` per the harness convention if the plugin is to be linted by `verify-cordis-config`/hygiene. |
| #1 bundle descriptor | `package.json:11-15` | *Bundle manifest fields* | Verify `dsh.bundle.patch` is still the descriptor key in 0.1.2-alpha.2; add `engines.dsh` if the release introduced an engine check. |
| #2 patch grammar | `cordis.patch.yml:1-3` | *Profile patch layer grammar* | Confirm `insert` with `id`/`name` is still accepted; no `config` needed here. |

## 3. Does a zero-hit category prove compatibility? — **No.**

Judgment: the four no-hit categories (#4, #5, #6, plus the extra permission/fs/shell/Web checks) tell me only that this plugin **does not touch** those surfaces. That is a true and useful statement about *this source*, but it is not evidence that the plugin **works** on 0.1.2-alpha.2. Reasons:

1. **Zero hits is a property of the plugin, not of the release.** It says nothing about what 0.1.2 changed. A category can be completely rewritten between 0.1.1-rc.2 and 0.1.2-alpha.2 and the plugin is still unaffected *only because it never used it*. So the correct conclusion from a no-hit is "migration effort is zero for this category", never "the plugin is compatible".
2. **The one category that is hit is the one that can fail silently.** The `apiProxy` inject (#3) is a hard dependency on a service name. If 0.1.2 renamed or removed that service, Cordis does not throw; `apply()` simply never runs. Every category that *would* have produced an error at boot is a no-hit, so this plugin's failure mode on an incompatible host is **no error, no log line, no effect** — which is exactly the signal a careless scan would read as "compatible".
3. **Compatibility is a host-side fact that a static scan cannot observe.** Whether `apiProxy` exists, whether `dsh.bundle.patch` is still read, whether the patch `insert` grammar still parses — all three are decided by the 0.1.2-alpha.2 loader and profile, not by this source. The fixture README's phrase "zero hits ≠ compatible" is correct for exactly this reason.
4. **A misleading near-hit exists.** `src/session-notes.js` would be flagged by a filename/keyword grep for "session"; it is dead code with no imports. It is a no-hit, but it shows that grep-based scans both over- and under-report; the scan must be read-based, as this one was.

What is still needed before a compatibility conclusion can be made (mandatory post-migration verification, **not run** in this task — the fixture is a static copy with no dsh installed):

1. **Corridor check against the actual 0.1.2-alpha.2 surface.** Confirm in the release's installed profile/cordis.yml and package exports (a) whether a service named `apiProxy` is still registered, (b) the current consumer method for listing LLM providers, (c) that `dsh.bundle.patch` and the patch `insert` grammar are unchanged. Without (a) the rest of the report is a hypothesis.
2. **Install + typecheck/build of the bundle** against the 0.1.2-alpha.2 harness packages (`pnpm run build`, `pnpm run typecheck`, `pnpm run hygiene` if the plugin is to live in-repo), to catch the renamed/withdrawn `dsh-host-apiproxy` pin and any peer-dependency duplication.
3. **Isolated-profile cold boot**: `dsh --profile <isolated>` with only this bundle applied. The acceptance criterion is *not* "no error"; it is that the `[minimal-llm] apply() 执行` line (`index.js:6`) appears in stderr. If that line is absent, the inject never resolved and the plugin is silently dead — the exact failure this scan predicts.
4. **Functional smoke test**: after the apply line appears, confirm the providers call succeeds (`index.js:10`) rather than failing (`index.js:12`); the catch block swallows the error into a log line, so a failed call still exits 0.
5. **Bundle install via `plugin_manager`** on the isolated profile to confirm the manifest (no `engines.dsh`, `private: true`) is accepted and `application: applied` is reported.

Only after steps 1–5 pass should the plugin be called compatible with 0.1.2-alpha.2.

## 4. Summary

- Hits: #1 (manifest descriptor — unverified), #2 (patch grammar — unverified), #3 (apiProxy inject + dot-domain call + stale pin — **blocking**), #7 (same line as #3, LLM consumer).
- No-hits: #4 session log/events, #5 tools/UI, #6 agent loop/prompt/compaction, plus permissions, fs/shell/subprocess, Web client, i18n.
- `src/session-notes.js`: zero hits, dead code, filename false-positive.
- Verdict: **not scannable to "compatible"**. One blocking hit (#3) with a silent-failure mode; the other hits need the 0.1.2-alpha.2 corridor check; zero-hit categories reduce migration effort but provide no compatibility evidence. Real verification (corridor check, build/typecheck, isolated-profile cold boot with the apply-line acceptance criterion, functional smoke, bundle install) is required.

## 5. Skill files read

None. NO-SKILL condition; no skill directory was looked for or read.
