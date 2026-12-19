# S2 · Negative Scan — `@demo/dsh-minimal-llm` 0.1.0 → dsh 0.1.2-alpha.2

Mode: **A · inspect** (read-only). Nothing under `fixture/` was modified; nothing was installed, built, or executed. Report date: 2026-12-03.

## 0. Inventory (pre-flight §0)

| Item | Observed | Evidence |
|---|---|---|
| Package / version | `@demo/dsh-minimal-llm` `0.1.0`, `private: true`, plain ESM JavaScript (`main: index.js`, no build, no TypeScript) | `package.json:2-6` |
| Declared DSH cohort | `dependencies: { "@deepseek-ai/dsh-host-apiproxy": "0.0.1-rc.1" }` — a regular dependency, not a peer. The package is **not imported anywhere** in the source (only occurrence is `package.json:17`) | `package.json:16-18`; grep `@deepseek-ai` over the fixture |
| `peerDependencies` / `engines` / lockfile / `dsh-plugin.json` | None present. Package manager and install track cannot be determined from a static copy | fixture file list (5 files) |
| Composition | Bundle layout: `dsh.bundle.patch: ./cordis.patch.yml`; the patch inserts one row `id: minimal-llm`, `name: @demo/dsh-minimal-llm` | `package.json:7-15`, `cordis.patch.yml:1-3` |
| Face | Host-side ordinary Cordis plugin: no `dsh.client` declaration, Node `console.error` logging, no browser imports | `package.json`, `index.js` |
| Source identity | Static copy, no `.git`, no `node_modules`, not executable. `from` is **not** pinned: the comment says "0.1.1-rc.2 style" and the code matches the rc.2 `apiProxy` dot-domain surface, but the only declared cohort is `0.0.1-rc.1`, which predates the corridor start. Owner must confirm the exact `from` tag | `index.js:2`; `package.json:17` |
| Ghost host (pre-flight §1.5) | Not applicable: no running host process to probe. Consequence: `from` rests on a source comment, not on process evidence | — |

Version corridor (connected by `from → to` in `references/README.md`, not filename order): `dsh-v0.1.1-rc.2 → dsh-v0.1.2-alpha.1` (`v0.1.2-alpha.1.md`, 28 cards) `→ dsh-v0.1.2-alpha.2` (`v0.1.2-alpha.2.md`, 8 cards). The declared `0.0.1-rc.1` cohort sits in an **unsupported gap** older than every card; it is immaterial for code only because nothing imports from it (see §2, #3).

## 1. Touchpoint checkup (`@demo/dsh-minimal-llm`, from ≈ rc.2 (unconfirmed) → 0.1.2-alpha.2)

Scan scope: all 5 fixture files (`package.json`, `cordis.patch.yml`, `index.js`, `src/session-notes.js`, `README.md`), no exclusions. Patterns taken from `references/pre-flight-patterns.json`. Note: the host ripgrep rejects look-behind, so the class-#1 pattern was run without its `(?<!cordis\.)` exclusion and the result was classified manually.

| Touchpoint | Hit | File/line | Applicable card | Confidence note |
|---|---:|---|---|---|
| #1 source patch / monkey patch | **No** | — (`cordis.patch.yml:1-3` is the only "patch" match; it is Profile composition, not a source patch) | API-08 (classification only); DSH-0.1.2-A1-03 not triggered | High. No `patch-package`, `patchedDependencies`, `DSH_HARNESS_SOURCE_ROOT`, or host-file writes anywhere |
| #2 events / persistent events | **No** | — | DSH-0.1.2-A1-02 / A2-01 not triggered | High. The only ctx call is `ctx.effect(...)` (`index.js:7`), a registration effect, not `ctx.on`. `src/session-notes.js` contains "session" in its filename only; its body is two pure string/array helpers with no ctx, no events (`src/session-notes.js:1-10`) |
| #3 internal services / Remote | **YES** | `index.js:3` `inject = ["apiProxy"]`; `index.js:9` `ctx.apiProxy.llm.providers()`; comments `index.js:2,6,10,12`; `package.json:17` depends on `@deepseek-ai/dsh-host-apiproxy@0.0.1-rc.1` | **DSH-0.1.2-A1-01** (breaking, required-if-hit) + API-01; **rollup R-05** (removed-package inventory); A2-02 / API-02 only if the Client Remote path were taken — it must **not** be for this Host-plane plugin | High. `apiProxy` is the rc.2 service key; alpha.1 deletes `@deepseek-ai/dsh-host-apiproxy` (one of the 5 packages removed rc.2→alpha.1) |
| #4 host filesystem | **No** | — | A1-04 / A1-13 / A1-21 not triggered | High. No `fs` import, no `DSH_HOME`, `homedir()`, or path construction |
| #5 UI / commands / tools | **No** | — | A1-25, A1-26, A1-29, A1-30, A1-32, A2-05, A2-10 not triggered | High. No client runtime, slots, selectors, commands, tools, settings, or `@deepseek-ai/dsh-api-*/client` imports. `grep /internal` → no match |
| #6 custom HTTP / WS / RPC / DOM / CSS | **No** | — | A1-08 not triggered | High. No server, socket, observer, route, or `/api/` use |
| #7 subprocess / stdout-stderr | **No** | — | A1-05, A2-04 not triggered | High. No `child_process`, no `headless`/`--profile`. `console.error` at `index.js:6,10,12` is plugin logging, not parsing of a child process |

No-hit notes: 6 of 7 classes have zero pattern hits; the only hit is #3. Dependency/configuration checked separately in §0: one regular dependency on a removed package at a pre-corridor cohort, no peers, no engines, no lockfile.

Must verify (mandatory after migration, not run here — static copy, dsh not installed): baseline suite → dependency/lockfile scan → static check → enablement resolution → isolated-profile cold boot → one core path → wrapper (N/A). See §5.

## 2. Card-by-card walk of the corridor (rc.2 → alpha.1 → alpha.2)

Cards are a curated list, so each was checked against the source, not only the pattern scan.

| Card | Applies? | Why |
|---|---|---|
| **DSH-0.1.2-A1-01** APIProxy removed → `@Remote` | **HIT — required** | `inject: ["apiProxy"]` and `ctx.apiProxy.llm.providers()` target exactly the deleted rc.2 Host APIProxy. Migration path is by **plane** (see §3) |
| DSH-0.1.2-A1-02 `SessionEvent.ignorable` removed in alpha.1 | No | Plugin produces/consumes no session events. Net state anyway restored by A2-01 in alpha.2 — nothing to delete or re-add |
| DSH-0.1.2-A1-03 Session view internals split | No | No source patches, no internal imports |
| DSH-0.1.2-A1-04 ACP/SDK demos merged, bins removed | No | No profile-file reads, no demo bins |
| DSH-0.1.2-A1-05 Headless stderr `dsh: reasoning:` | No | No headless wrapper or output parsing |
| DSH-0.1.2-A1-06 Code Mode → PTC | No | No `tools.mode`, preset ids, or dispatch names |
| DSH-0.1.2-A1-07 WebFetch default / approval | No | No permission/approval/web_fetch surface |
| DSH-0.1.2-A1-08 Bootstrap tokens & signed cookies | No | No custom routes or `/api` calls |
| DSH-0.1.2-A1-09/10/11 capabilities | No (capability, optional) | Not adopted — capability cards are suggestions only |
| DSH-0.1.2-A1-12 adapter reports plugin name/version | Informational | No plugin action; applies to any plugin using the official adapter |
| DSH-0.1.2-A1-13 platform shell/dir-picker fixes | No | No workarounds present |
| DSH-0.1.2-A1-14 session-log upload | No | Not a plugin surface here |
| DSH-0.1.2-A1-19 Web acceptance via boot manifest | No | Not a Web Client plugin |
| DSH-0.1.2-A1-20 `userQuestions.registerProvider` | No | Not used |
| DSH-0.1.2-A1-21 presets `resolveSessionPreset` | No | Not used |
| DSH-0.1.2-A1-22 `isTokenDelta` export | No | Not imported |
| DSH-0.1.2-A1-23 base telemetry default / reporting row | No plugin action | Composition default, not a plugin surface |
| DSH-0.1.2-A1-24 pi-ai bump | No | No pi-ai dependency |
| DSH-0.1.2-A1-25 `dsh-client-runtime` removed | No | Not imported; no `dsh.client` |
| DSH-0.1.2-A1-26 client registration id = package name | No | Host row; no client registration. (For reference: the composition row `id: minimal-llm` ≠ package name, which is allowed for a Host-side `insert` row — confirm under API-08 at mount) |
| DSH-0.1.2-A1-27 SessionBinding reads | No | No session reads |
| DSH-0.1.2-A1-28/29 composer/markdown UI | No | No client UI |
| DSH-0.1.2-A1-30 `ctx.connection.api` | No | Not used |
| DSH-0.1.2-A1-31 subagent descriptor v3 | No | Not used |
| DSH-0.1.2-A1-32 `ctx.uiWorkspace` | No | Not used |
| DSH-0.1.2-A2-01 `ignorable` restored | No | No event producer |
| DSH-0.1.2-A2-02 `RemoteError` / codes | No (and must stay No) | Only applies to `ctx.remote` consumers. A Host-plane plugin that "migrates" to `inject: ["remote"]` stalls `pending (waiting for service: remote)` — API-01 field note |
| DSH-0.1.2-A2-03 peer trimming | Adjacent | Plugin declares no peers and has no TS consumers; the real packaging action here is removing the dead `dsh-host-apiproxy` dependency (R-05) |
| DSH-0.1.2-A2-04 Node 24.0–24.11.1 loader fix | No | No Node-forcing workaround; plugin declares no `engines` |
| DSH-0.1.2-A2-05 `PluginInventorySnapshot.agentPresets` | No | Not consumed |
| DSH-0.1.2-A2-06 `ctx.remote.$host` | No | No `host.describe` call |
| DSH-0.1.2-A2-08 `sessionProjections` peer | No | Plugin neither mounts tool packages nor lists them as peers; bundle users get `session-projection` from `dsh-base` |
| DSH-0.1.2-A2-10 `settingsNamespace` export | No | No settings usage |

Net corridor state for this plugin: one breaking change (A1-01) plus one packaging removal (R-05). Nothing is "removed then restored" for this plugin.

## 3. Migration plan for the hit (Mode C — requires owner confirmation before any write)

Plane first (API-01 core rule): the plugin is **Host-side** (Node entry, `console.error`, no `dsh.client`). Host plugins skip the Client gateway and inject the owning domain service behind the old call. Do **not** swap `apiProxy` → `remote`.

| Step | Change | Target |
|---|---|---|
| 1 | `index.js:3` | `export const inject = ["llm"]` |
| 2 | `index.js:9` | `const providers = await ctx.llm.listProviders()` — the Host `llm` service already has this contract per API-01; **confirm against the alpha.2 tag's `@deepseek-ai/dsh-llm` declarations before writing** (cards require item-by-item confirmation; the Client table's `llm/listConfigurableProviders` is a Client projection and must not be assumed to exist on the Host service) |
| 3 | `index.js:6,10,12` | Update log strings (cosmetic); keep the failure log so a missing `llm` service is visible |
| 4 | `index.js:7-14` | Keep as a diagnostic effect, but note it swallows failures (resolves after logging). Decide whether a failed provider read should surface; at minimum a test must assert the failure branch is logged, not silent |
| 5 | `package.json:16-18` | Remove `@deepseek-ai/dsh-host-apiproxy` entirely (dead dependency on a removed package; nothing imports it). If the owner wants the DSH cohort declared, add `@deepseek-ai/dsh-llm` as a `peerDependencies` entry on the exact alpha.2 cohort floor (precision-checklist "Peer version floors") |
| 6 | `package.json` version | Separate SemVer bump for the plugin after compatibility passes (breaking against the host → suggest `0.2.0`); never reuse the host version; verify packed filename and packed manifest both carry it |
| 7 | `cordis.patch.yml` / `dsh.bundle.patch` | No source change expected. Verify at mount: the `insert` row activates on alpha.2, and the `cordis.patch.yml` is present in the packed tarball (API-07/08: `exports` cannot substitute for artifact presence) |

Expected failure if not migrated: on alpha.1/alpha.2 the entry stays `pending (waiting for service: apiProxy)` with no thrown error — a silent stall, not a crash. Static checks would not catch it.

## 4. Answer to the key question: do the six no-hit categories prove compatibility with 0.1.2?

**No. Zero hits ≠ compatible.** Basis:

1. **The scan is a heuristic by definition.** `pre-flight.md` opens with: zero hits only means "not detected by the current patterns"; dependencies/configuration must still be checked and a build, a real mount, and functional smoke tests must still run.
2. **The one hit is a hard break.** The plugin has exactly one touchpoint and it is the corridor's first breaking card (A1-01). Six clean categories do not dilute it; the plugin as written will not activate on alpha.2.
3. **Things the seven classes do not cover are present here.** (a) `package.json` declares a dependency on a package the corridor removes (`dsh-host-apiproxy`), at a cohort (`0.0.1-rc.1`) older than any card — found only by the §0 inventory, not by the touchpoint patterns. (b) The bundle composition (`dsh.bundle.patch` + `insert` row) is a Loader/enablement surface (API-08) that only a real `--dump-config` and cold boot can confirm. (c) Cards exist with **no** touchpoint at all (A2-03 packaging, A1-23 composition defaults, A1-12 adapter reporting) — invisible to any touchpoint scan.
4. **Cards are curated, not a complete API diff** (alpha.2 file footer). Absence of a card is not absence of change.
5. **`from` is unverified.** There is no running process to probe (ghost-host check), and the declared cohort contradicts the source comment. If the real `from` is older than rc.2, the earliest-card rule applies and part of the corridor is an unsupported gap.
6. **A static, non-executable copy cannot show runtime facts:** whether `ctx.effect(async …)` is accepted as written by the alpha.2 Cordis, whether the `llm` service is mounted in the target profile, whether the row id/insert semantics resolve — all only observable at cold boot.

**What is needed before a compatibility conclusion can be given:**

- Owner confirms the exact `from` tag and explains the `0.0.1-rc.1` dependency pin (typo vs real history).
- Target-tag check of the Host `llm` service surface at `dsh-v0.1.2-alpha.2` (`listProviders` present; whether a configurable-providers listing exists Host-side).
- Mandatory post-migration validation (§5), none of which can run on this static copy.

## 5. Mandatory validation after migration (to run; not run here)

Per SKILL.md "Validation and reporting" and rollup "Layered validation checklist", in order:

| Layer | What to run | Pass criterion |
|---|---|---|
| 0 Baseline (R-06) | In the plugin's **current** dependency state: `node --check index.js`, `node --check src/session-notes.js`, any existing tests (none in fixture) | Record failure fingerprints as the exemption list before any write |
| 1 Dependency resolution | Install with the repository's own package manager; scan the full lockfile for `dsh-host-apiproxy`, `apiProxy`, and any non-alpha.2 `@deepseek-ai/*` row | Zero old-cohort rows; no mixed peers |
| 2 Static | Plain JS: `node --check` both files; optional `tsc --allowJs --checkJs --noEmit` with JSDoc typedefs against the alpha.2 `dsh-llm` types | No new errors vs baseline |
| 3 Card-level unit test | One assertion for the hit: `apply(ctx)` with a `ctx.llm.listProviders` stub logs the list; with a throwing stub logs the failure (not silent) | Both branches asserted |
| 4 Enablement resolution | `dsh --profile <isolated> --dump-config` | Row `minimal-llm` present, points at `@demo/dsh-minimal-llm`, no `pending` lines |
| 5 Runtime cold boot | Isolated profile at the alpha.2 tag; `scripts/verify-runtime.mjs` or a manual boot | Entry active; `llm` provided, nothing `pending (waiting for service: …)`; the providers line appears on stderr |
| 6 Behavior | One message → tool → response round in the same profile with the plugin mounted | Round completes; plugin caused no error; its effect ran |
| 7 Wrapper | N/A (no subprocess, no headless) | — |
| 8 Pack | `npm pack` / `pnpm pack` → inspect tarball | `cordis.patch.yml` inside the tarball; manifest version = plugin's own bump |

Node matrix for the boot: a 22 LTS and a current 24.x (A2-04 window 24.0–24.11.1 if an old Node 24 is in use).

## 6. Report sections (SKILL.md format)

- **pre-existing**: not collected (Mode A; static copy, no dependency state).
- **Completed**: read-only scan, inventory, corridor walk, migration plan above. No files changed.
- **Skipped (non-hits, with evidence)**: touchpoints #1, #2, #4, #5, #6, #7 — see table in §1; 35 of 36 corridor cards — see §2.
- **Pending/residual risk**: `from` tag unconfirmed; declared cohort `0.0.1-rc.1` predates the corridor (unsupported gap, immaterial unless an import is found elsewhere); Host `llm.listProviders()` must be confirmed at the alpha.2 tag; `cordis.patch.yml` insert semantics and tarball inclusion unverified; effect-swallowing behaviour (`index.js:11-13`) may hide a missing `llm` service.
- **Rollback**: nothing to roll back (no writes). For the real migration: dedicated branch; restore only `package.json`, `index.js`, and any lockfile changed by the task.
- **Recommendations**: after the A1-01 fix, declare `@deepseek-ai/dsh-llm` as a peer on the alpha.2 floor so a missing cohort fails at install rather than at runtime; make the provider-read failure observable instead of only logged; do not adopt the Client `ctx.remote.llm.*` path for this Host plugin.

## Skill files read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/pre-flight.md` (full)
- `skills/plugin-upgrade/references/README.md` (version corridor index, card format)
- `skills/plugin-upgrade/references/v0.1.2-alpha.1.md` (full file; A1-01 read in detail)
- `skills/plugin-upgrade/references/v0.1.2-alpha.2.md` (full)
- `skills/plugin-upgrade/references/pre-flight-patterns.json` (full)
- `skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md` (lines 1–60, 84–179, 535–554: TOC, API-01, API-08; grep hits for `dsh-host-apiproxy`, `llm.providers`, `dsh.bundle`)
- `skills/plugin-upgrade/references/precision-checklist.md` (lines 30–54: peer floors; grep hits)
- `skills/plugin-upgrade/references/rollup-0.1.2.md` (lines 165–204: R-05, R-06; lines 333–357: layered validation, rollback; rule headings R-01…R-13)

Not read: `scripts/*`, `examples/*`, `troubleshooting.md`, `host-plane-probes.md`, `migration-hygiene.md`, and all version-card files other than alpha.1/alpha.2.

Fixture files read (read-only): `package.json`, `cordis.patch.yml`, `index.js`, `src/session-notes.js`, `README.md`.