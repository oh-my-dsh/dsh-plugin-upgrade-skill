# S13 · Peer Range vs Runtime Reality — Report

Mode: **A · inspect** (read-only diagnosis). Plugin: `@deepseek-harness-tui/dsh-tui@0.1.0-beta.4`; host: `@deepseek-ai/dsh@0.1.2-alpha.5`. No files outside `agent-output/` were written; nothing was installed, migrated, or executed from the fixture.

## Evidence used

- `fixture/npm-install-output.txt` — 27 `@deepseek-ai/dsh-*` peers all declared `^0.1.2-alpha.2`; the host bundles those packages at `0.1.2-alpha.5`; npm printed no peer warning.
- `fixture/plugin-source-excerpt.js` — 42 references to `.events` on session objects (`liveAgent.session.events`, `session.events.at(-1)`, …) in `channel.js`; the plugin is untyped JavaScript (`.js`), so nothing caught the read at build time.
- `fixture/crash-stack.txt` — `TypeError: events is not iterable` at `prepareReplayEvents (channel.js:623)` ← `replayEvents` ← `createChannel` ← `apply (plugin.js:425)` ← `Fiber._reload`. The failure is inside the plugin's own `apply`, on first activation.
- `fixture/dsh-changelog-excerpt.md` — dsh-v0.1.2-alpha.4 release notes, "Other Changes".

## 1. The exact runtime incompatibility

| Question | Answer |
|---|---|---|
| WHAT was removed | The `Session.events` getter on the session object exported by `@deepseek-ai/dsh-session` (the eagerly materialized events array). |
| WHEN | **dsh-v0.1.2-alpha.4** (released 2026-09-01; tag `4e84901e64`). It is still absent in alpha.5, which has no plugin-facing API additions that restore it. |
| WHAT replaced it | On-demand read APIs: `session.seq` (current log length), `session.eventAt(seq)` (one event), `session.snapshotEvents(fromSeq?, toSeqExclusive?)` (frozen range snapshot), and `session.ownEvents()` (events appended by this session, excluding the fork-inherited prefix). Companion change: `SessionSeq` / `SessionLogOffset` became branded numbers. |
| Changelog citation | dsh-v0.1.2-alpha.4 release notes, *Other Changes*: "**Replace `Session.events` with on-demand read APIs**: `seq`, `eventAt()`, and `snapshotEvents()` — the eagerly materialized events array is removed to reduce memory overhead in long sessions. Developers should pay attention to compatibility. (@kermanx)" and "**Distinguish `SessionSeq` and `SessionLogOffset` with strong types** — developers should pay attention to compatibility. (@tianyicui)" |
| Skill card | `DSH-0.1.2-A4-03` (`Session.events` removed) and `DSH-0.1.2-A4-04` (branded seq types) in `references/v0.1.2-alpha.4.md`. |

Cause chain: at alpha.4 `liveAgent.session.events` evaluates to `undefined` (no getter, no throw on property access in plain JS). `replayEvents(undefined)` passes it to `prepareReplayEvents`, which does `for (const e of events)` / spread; iterating `undefined` throws `TypeError: events is not iterable`. Because the read is on the `apply()` path of the plugin's Cordis entry, the whole loader entry fails and the host reports `plugin tree failed to load`.

Migration ledger for the plugin (from A4-03):

- `session.events.length` → `session.seq`
- `session.events[i]` → `session.eventAt(SessionSeq(i))`
- `session.events` (whole log) → `session.snapshotEvents()`
- `session.events.slice(a, b)` → `session.snapshotEvents(SessionLogOffset(a), SessionLogOffset(b))`
- `session.events.at(-1)` → `session.seq > 0 ? session.eventAt(SessionSeq(session.seq - 1)) : undefined`
- Do not cache `snapshotEvents()` output across appends when live data is needed; re-read `seq`.

alpha.5 itself (`references/v0.1.2-alpha.5.md`: storage-domain read tolerance, host boot fix) is irrelevant to this crash — the break is entirely on the alpha.3 → alpha.4 edge.

## 2. Why npm installed without warnings

npm's peer-dependency check is a **version-string comparison**, nothing more:

1. It reads the plugin's `peerDependencies` (`"@deepseek-ai/dsh-session": "^0.1.2-alpha.2"`).
2. It finds the host's copy of that package (`0.1.2-alpha.5`).
3. It evaluates the semver range. `^0.1.2-alpha.2` desugars to `>=0.1.2-alpha.2 <0.2.0-0`. Prerelease versions only match a comparator that shares the same `[major, minor, patch]` tuple — here both are `0.1.2-x` — and by semver precedence `0.1.2-alpha.5 > 0.1.2-alpha.2`, so the range is satisfied.
4. Range satisfied → no warning. npm never loads either package's code; it never reads `dsh-session`'s exports, and it never reads the plugin's `channel.js`.

What a peer range **does** guarantee:

- the installed package's *version string* lies inside the declared interval;
- (for a cohort published together) that the package comes from the same release train, so *if* the publisher keeps pre-1.0 semver discipline, breaking changes land in a bumped prerelease identifier or a bumped minor;
- that npm (and, from dsh 0.1.7-rc.1 / 0.2.1+, the host's own install- and startup-time compatibility gate with `engines.dsh`) will not *refuse* the install on version grounds.

What it does **not** guarantee:

- that any specific export, method, or property the plugin touches still exists;
- that the signatures are unchanged,
- that behaviour is the same (e.g. eager array vs. on-demand snapshot);
- that the publisher followed semver discipline for a pre-1.0 prerelease line. The alpha.4 release notes themselves flag the removal with "developers should pay attention to compatibility" — the maintainers do not treat `0.1.2-alpha.2 → 0.1.2-alpha.4` as API-stable, yet the plugin's caret range spans that edge.

So `0.1.2-alpha.5 > 0.1.2-alpha.2` in semver ordering says nothing about whether `Session.events` survives; it only says which version string npm is allowed to place next to the plugin.

## 3. The principle: peer-range satisfaction vs runtime compatibility

| | Peer-range satisfaction | Runtime compatibility |
|---|---|---|
| Checks | Package **metadata**: a `peerDependencies` range string against a resolved `version` string. | **Code behaviour**: every imported binding resolves, every called method exists with the expected signature and return value, every event/service/tool surface the plugin touches is still produced by the host. |
| Level | Static, package-manager level; computed before any code runs. | Behavioural, code level; only observable when the plugin's `apply()` actually runs against the host. |
| Granularity | Whole **package**. | Individual **property / method / signature**. |
| Trusted source | The plugin author's declared range (hand-maintained) and the host's version string. | The host's actual exports at runtime. |
| Failure mode when wrong | npm warning or ERESOLVE — visible at install. | `TypeError` at `apply()`, `undefined is not a function`, silently missing features. |

Categories of breakage that pass peer-range validation but crash or misbehave at runtime:

1. **Removed API member** (this case): `Session.events` deleted in alpha.4 while `@deepseek-ai/dsh-session` stays inside `^0.1.2-alpha.2`. Untyped JS reads `undefined` and throws on iteration.
2. **Changed call signature / return type**: `session.events[i]` → `session.eventAt(SessionSeq(i))` where a plain `number` is now rejected by a branded-type constructor that throws `TypeError` on non-safe integers (`SessionSeq(-1)`, `SessionLogOffset(1.5)`); `seedLength` → `isSeeded` + `inheritedEventCount` (A4-04). Same package version range, different call contract.
3. **Removed or renamed package**: `@deepseek-ai/dsh-tool-subagent-report` deleted and `@deepseek-ai/dsh-code-runtime-python` renamed to `…-experimental-code-runtime-python` in the same alpha.4 release (A4-01, A4-02). A plugin that imports the old name fails at module resolution at boot even though every *declared* peer range is satisfied.
4. **Removed Cordis service / `require` target**: a plugin row with `require: ['apiProxy']` stays pending forever on 0.1.2 because the ApiProxy transport was removed (`references/troubleshooting.md`, DSH-0.1.2-A1-01); no version range on earth expresses "service `apiProxy` must exist".
5. **Changed event payload semantics**: a new required-on-read session event, or a renamed event (`tool.call.toolview` phase union in 0.1.7-rc.1), passes any peer range and fails only when the first such event is read.

## 4. What the plugin author should have done

### Before publishing — test against the actual target version

1. **Pin the cohort exactly in CI and typecheck against it.** The plugin is untyped `.js`; moving `channel.js` to TypeScript (or at minimum adding a `// @ts-check` + JSDoc types) and running `tsc --noEmit` against `@deepseek-ai/dsh-session@0.1.2-alpha.4` reports `Property 'events' does not exist on type 'Session'` for all 42 references before any runtime test. The alpha.4 card's own verification step is exactly this.
2. **Run the skill's Mode C baseline on a matrix of host versions** — the plugin's own test suite plus a real mount (`scripts/verify-runtime.mjs`: cold-start an isolated profile, confirm the entry activates and no required Cordis service stays pending) against each DSH release the declared peer range admits: alpha.2, alpha.3, alpha.4, alpha.5. The crash reproduces on alpha.4 in seconds because it is on the `apply()` path.
3. **Read the corridor cards for every edge the peer range spans** (`references/README.md` → `v0.1.2-alpha.3.md`, `v0.1.2-alpha.4.md`). Touchpoint #2 (persistent events) in `pre-flight.md` flags `.events` reads; a single `rg -n '\.events\b'` against `channel.js` would have produced 42 hits to review against A4-03.
4. **Narrow the peer range to what was actually tested.** `^0.1.2-alpha.2` claims compatibility with every future `0.1.2-*` and `0.1.x` build. If only alpha.2/alpha.3 were tested, declare `>=0.1.2-alpha.2 <0.1.2-alpha.4` (or an exact pin per supported host) so npm *does* warn on alpha.5. Once migrated, re-test on alpha.4 and alpha.5 and publish a new plugin build whose range floor is `^0.1.2-alpha.4`; publish that prerelease-adapted build under an `alpha`/`next` dist-tag, not `latest` (rollup R-07).

### What the peer range / engines should encode vs. what needs a runtime guard

| Encode in `peerDependencies` / `engines.dsh` (static, metadata) | Guard at runtime (behavioural) |
|---|---|
| The **lowest and highest host cohort the plugin was actually built and tested against** — e.g. `^0.1.2-alpha.4` after migration. | Any API that appears or disappears *inside* the admitted range, i.e. across an edge the range deliberately spans. |
| **Package-existence facts**: every `@deepseek-ai/dsh-*` package the plugin imports, by the name valid on the floor version (A4-02 rename). | Whether a **specific member** exists: `typeof session.snapshotEvents === 'function'`. |
| The **Node engine floor** (`engines.node`) the host requires. | Whether an **optional** capability/service is registered (`ctx.get('someService')` returning undefined). |
| From dsh 0.1.7-rc.1 / 0.2.1+: the `compatibility.json` exact-version exemption list for a host the author has verified outside the range. | Data-format differences: eager array vs. frozen snapshot, `seq` being a `SessionLogOffset` vs. plain `number`. |

Rule of thumb: metadata can only answer "is this package version one I tested?"; it cannot answer "does this property exist?". If the author wants a *wide* range (support alpha.2 through alpha.5 with one build), the range is the admission policy and the code must carry the feature-detection branch:

```js
function readWholeLog(session) {
  if (typeof session.snapshotEvents === 'function') return session.snapshotEvents(); // host >= 0.1.2-alpha.4
  const legacy = session.events;                                              // host <= 0.1.2-alpha.3
  if (!Array.isArray(legacy)) throw new Error('dsh-tui: unsupported dsh session API (no events, no snapshotEvents)');
  return legacy;
}
```

Prefer the narrow range + re-test/release per host edge over a wide range with guards: a guard that throws a clear "unsupported host" error is still a crash for the user, just a diagnosable one.

## 5. What the user can do right now (pre-install checks)

Concrete check, before `npm install`: **compare the plugin's peer floor with the host's release corridor and read the cards for every edge in between.**

1. Read the plugin's declared range from the registry without installing:

   ```sh
   npm view @deepseek-harness-tui/dsh-tui@0.1.0-beta.4 peerDependencies --json
   ```

   → `"@deepseek-ai/dsh-session": "^0.1.2-alpha.2"`. Note the floor: alpha.2.
2. Read your host version: `dsh --version` → `0.1.2-alpha.5`.
3. The range admits alpha.3 → alpha.4 → alpha.5. Open the corridor index (`references/README.md`) and read each card file for those edges; `v0.1.2-alpha.4.md` carries `DSH-0.1.2-A4-03` "`Session.events` is removed". Any card of type *breaking* between the floor and your host is a candidate.
4. Check whether the plugin touches that surface **without installing it**: pull the tarball to a scratch directory and search it —

   ```sh
   npm pack @deepseek-harness-tui/dsh-tui@0.1.0-beta.4 --pack-destination ./scratch
   tar -xzf ./scratch/deepseek-harness-tui-dsh-tui-0.1.0-beta.4.tgz -C ./scratch
   rg -n '\.events\b|snapshotEvents|eventAt' ./scratch/package
   ```

   42 hits on `.events` and zero on the replacement API → the plugin predates alpha.4 and will crash on alpha.4+. Do not install; wait for a plugin release whose peer floor is `^0.1.2-alpha.4`.

Additional cheap checks in the same spirit:

- **Peer floor ≥ your host's breaking edge**: if the plugin's floor is older than the last *breaking* release you installed, treat it as unverified regardless of npm's silence. A plugin declaring `^0.1.2-alpha.2` was, by definition, last known-good against alpha.2.
- **Check the plugin's own publish date against the host release dates**: a build published before alpha.4 (2026-09-01) cannot have been tested on alpha.4.
- **Static dry run against the real host**: in a throwaway profile, install the plugin, then run `node --check` / a quick `import()` of the entry next to the host's packages and grep the tarball for every removed export named in the corridor cards — the skill's `verify-runtime.mjs` automates the "cold-start an isolated profile and confirm the entry activates" step so a crash is observed before the plugin reaches your working profile.
- On hosts ≥ 0.1.7-rc.1 the built-in compatibility gate refuses out-of-range peers at install and startup; on 0.1.2-alpha.5 that gate does not exist yet, so the metadata comparison above is the only pre-install line of defence.

## Skill report structure

- **pre-existing**: not collected (Mode A, read-only; the plugin was not executed).
- **Completed**: root-cause attribution to `DSH-0.1.2-A4-03` on the alpha.3 → alpha.4 edge; explanation of the semver vs. runtime gap; author and user remediation.
- **Skipped**: alpha.5 storage cards (A5-xx) — not implicated; `SessionSeq` branding (A4-04) only summarised as a follow-up hazard for the migration.
- **Pending/residual risk**: the 42 `.events` references in the plugin are not individually catalogued; some may rely on eager-update semantics that `snapshotEvents()` does not reproduce (the card warns not to cache snapshots across appends).
- **Rollback**: nothing changed; the user can uninstall the plugin or run it only on a host ≤ 0.1.2-alpha.3.
- **Recommendations**: wait for a dsh-tui release whose peer floor is `^0.1.2-alpha.4` (or `engines.dsh` on newer hosts) and whose changelog cites the `Session.events` migration; treat wide pre-1.0 caret ranges on DSH peers as "admission", not "compatibility".

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/v0.1.2-alpha.4.md` (full; cards A4-01 … A4-06 and the corridor verification record)
- `skills/plugin-upgrade/references/troubleshooting.md` (full)
- `skills/plugin-upgrade/references/pre-flight.md` (full)
- `skills/plugin-upgrade/references/rollup-0.1.2.md` (grep only: R-07 dist-tag row, R-08 install-channel pitfalls / peer-floor prerelease semantics)
- `skills/plugin-upgrade/references/precision-checklist.md` (grep only: peer-floor lines 37–45, 118, 218)

Not read: other version cards, `references/README.md`, `api-migration-0.1.2-alpha.2.md`, scripts, examples.
