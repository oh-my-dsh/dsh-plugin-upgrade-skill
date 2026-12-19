# S1 · Touchpoint Inspection Report · legacy-plugin (0.1.1 era → dsh 0.1.2-alpha.2)

- Mode: **A · inspect (read-only)** per `plugin-upgrade/SKILL.md`. No file under `fixture/` or `skills/` was created, modified, or deleted; nothing was installed, built, executed from the fixture, or fetched from the network. The only executed programs were the skill's own read-only helpers (`plan-migration.mjs`, `inject-lint.mjs`), which only read the fixture and print to stdout.
- Fixture: `…/S1-static-scan/fixture/` — 6 files, all read in full: `README.md` (documentation only), `package.json`, `cordis.patch.yml`, `patch.yml`, `scripts/apply-patch.mjs`, `src/index.ts`. No subdirectories beyond `scripts/` and `src/`; no lockfile, no tests, no CI, no `node_modules`, no hidden files (glob `**/*`).
- Corridor (built from the `from → to` edges in `references/README.md`, not by filename order): `dsh-v0.1.1-rc.2` → [`v0.1.2-alpha.1.md`, 28 cards, `DSH-0.1.2-A1-xx`] → `dsh-v0.1.2-alpha.2` [`v0.1.2-alpha.2.md`, 8 cards, `DSH-0.1.2-A2-xx`]. Two edges only. `v0.1.1-rc.2.md` (`DSH-0.1.1-R2-01..03`, rc.1→rc.2, image attachment refs) lies **before** the corridor and is out of scope; none of its subjects appear in the fixture anyway.
- Date: 2026-12-03. Skill root: `…/S1-static-scan/skills/plugin-upgrade/`.

## 0. Configuration and dependency inventory (pre-flight step 0)

| Item | Observed | Consequence |
|---|---|---|
| `package.json` | `name: legacy-plugin`, `version: 0.1.1`, `private: true`, `type: module`, script `apply-patch`. **No `peerDependencies`, no `engines`, no `@deepseek-ai/*` dependencies**, no `dsh.client`, no `dsh.bundle.patch`. | `version: 0.1.1` is the **plugin's own** version, not evidence of the DSH cohort. The cohort cannot be confirmed from any manifest; the corridor `from` (rc.2) is taken from the brief. This is a recorded gap, not a verified fact. |
| Imports vs. declarations | `src/index.ts:10` imports `@deepseek-ai/dsh-session-view/internal` but `package.json` declares no dependency on it. | On a real install this is an undeclared dependency (resolves only by hoisting/accident). `inject-lint.mjs` reports `cordisPeer: null`, `cordisOk: false`, verdict `FIX-REQUIRED`. |
| Lockfile / `dsh-plugin.json` / `agent.cordis.yml` / legacy `cordis.yml` | absent | Dependency resolution, enablement, and install track cannot be checked statically. |
| Composition | `cordis.patch.yml` row `id: legacy-plugin`, `name: legacy-plugin`, `config: {}`, `patch: [patch.yml]` | Row `name` equals `package.json#name` (aligned with the A1-26 rule, should a client half ever be added). The `patch:` key is **not** a Loader row field documented anywhere in the skill material; treat it as plugin-owned metadata and confirm against the alpha.2 CLI Profile/Bundle layer reference (API-08) — *pending*. Whether this file is a bundle patch (`dsh.bundle.patch`) or a profile overlay is unknown, which decides its precedence layer. |
| Face | `src/index.ts` is Node-only (`node:http`, `node:os`, `node:fs`, `node:child_process`); no client bundle. | **Host plane / ordinary Cordis plugin.** This decides the A1-01 migration direction (see #3). |
| Ghost host (step 1.5) | Not applicable: static copy, no running host. | Nothing to probe. |

## 1. Touchpoint checkup (legacy-plugin, dsh-v0.1.1-rc.2 → dsh-v0.1.2-alpha.2)

**All seven categories hit.** There is no no-hit category; §3 therefore documents the within-category negative findings and the scan limits instead.

| Touchpoint | Hit | File/line | Applicable card(s) (corridor net state) | Confidence note |
|---|---:|---|---|---|
| #1 patch | **yes** | `patch.yml:1-6`; `scripts/apply-patch.mjs:5-9`; `cordis.patch.yml:2-6` (composition, not a patch) | **DSH-0.1.2-A1-03** (required-if-hit); API-08 for the `.yml` classification | High on classification; target path/symbol mapping **pending** (no card names where `SessionView` went) |
| #2 events | **yes** | `src/index.ts:15-19` (producer, `ignorable: true`); `:20-22` (observer) | **DSH-0.1.2-A2-01** (net); **DSH-0.1.2-A1-02** folded away (its level is `required-if-target-is-alpha.1`) | High on the fold; whether the write path persists at all is **unverified** |
| #3 services/Remote | **yes** | `src/index.ts:26-27`, `:30-31` (`ctx.get('apiProxy')` + `invoke`); `:10` (`/internal` subpath) | **DSH-0.1.2-A1-01** (breaking); API-01, API-07 | High on A1-01; host-plane service for `session.rename` **pending** |
| #4 filesystem | **yes** | `src/index.ts:5-7`, `:36-37` (`~/.dsh/profiles/default`) | **DSH-0.1.2-A1-04** (required-if-hit) | High |
| #5 UI/commands/tools | **yes** | `src/index.ts:10` (internal import); `:41-43` (`ctx.contributes.registerCommand` → `new SessionView`) | **DSH-0.1.2-A1-03** (required-if-hit); API-07 | High on classification; replacement seam **pending** |
| #6 custom channel | **yes** | `src/index.ts:4`, `:47-54` (raw `node:http` on `127.0.0.1:43121`, `/api/legacy`) | **DSH-0.1.2-A1-08** (security, required-if-hit) + precision-checklist channel-auth section | High |
| #7 subprocess/output | **yes** | `scripts/apply-patch.mjs:12-19`; `src/index.ts:57-67` | **DSH-0.1.2-A1-05** (required-if-hit); API-06; **DSH-0.1.2-A1-04** (launcher/profile source of truth) | High |

Heuristic cross-check: `plan-migration.mjs` detected all seven classes but lists **one location per file per class** — it did not report `src/index.ts:10` (`/internal`), `:51` (loopback), `:59` (`spawn`, `--profile`), or `scripts/apply-patch.mjs:12` (`execFileSync`). `inject-lint.mjs` returned `rawWebServerRouteFiles: []` because it only recognises `ctx.webServer.register`, not a raw `node:http` server. Both outputs are consistent with the skill's warning that these tools are heuristic; the line lists below are from the manual read.

## 2. Hits, coupling points, and card mapping

### #1 · Source patch / monkey patch — HIT

**Coupling points**
- `patch.yml:2-6` — a real patch surface: `target: src/session/view/SessionView.ts`, `replacements: find 'export function renderSessionView' → replace 'export function renderSessionViewPatched'`. This is a string replacement of **host source** (an exported host function is renamed), not profile composition.
- `scripts/apply-patch.mjs:5-9` — requires `DSH_HARNESS_SOURCE_ROOT` (a host source checkout), reads `patch.yml` from cwd and logs 'applying patch surface'. This is the dsh-tui pattern cited in the A1-03 field note. The script as written stops after reading (static fixture); the real script would write into the host source tree under `DSH_HARNESS_SOURCE_ROOT`.
- `cordis.patch.yml:2-6` — row `legacy-plugin` with a `patch:` pointer to `patch.yml`. **Classification per API-08**: `cordis.patch.yml` is the official Loader composition overlay; a filename containing `patch` is not a #1 hit by itself. It is listed here only because it declares the plugin's own intent to apply `patch.yml`. Its migration is a *composition* check (row `id`/`name`, whole-`config` replacement, layer precedence), not a source-patch check.

**Card mapping**
- **DSH-0.1.2-A1-03** 'Session view internals split up extensively' (alpha.1, breaking, touchpoints #1/#5, required-if-hit): 'Patch target paths, internal imports, or UI registration points no longer work.' Recipe: compose the patch surface against the exact target tag; every old target must map to a target-version file or carry an explicit removal reason; do not guess new paths. The skill material does **not** record where `src/session/view/SessionView.ts` or `renderSessionView` went at alpha.1/alpha.2 → **pending confirmation against `dsh-v0.1.2-alpha.2`**. If the file was split into owning modules, the single find/replace is most likely **obsolete/conflicting**, not 'needs rebase'.
- **DSH-0.1.2-A1-01** declares '#3; indirectly #1', but its subject is the removal of the `@deepseek-ai/dsh-host-apiproxy` package. The fixture patches session-view, not apiproxy, so the indirect #1 attribution does not bind here.
- No other card in the two edges touches host-source patching.

Residual (not corridor-related but real): the replacement renames an exported host function; any host importer of `renderSessionView` breaks unless the patch also rewrites call sites.

### #2 · Internal event names and persistent events — HIT

**Coupling points**
- `src/index.ts:15-19` — **producer** role: `ctx.emit('session/event', { type: 'legacy/informational-note', ignorable: true, payload: {…} })`. A third-party event type outside `SessionEventMap`, carrying the omission-safety marker.
- `src/index.ts:20-22` — **plain observer** role: `ctx.on('session/event', …)` logs every event type. The plugin implements no persistence, reload, or transport role.
- Pre-flight's second pattern set (`tool/code-dispatch`, `tools-code-mode`, `connection/reset`) — no match.

**Card mapping — the corridor fold**
- **DSH-0.1.2-A1-02** (alpha.1): `SessionEvent.ignorable` *temporarily removed*; its action level is literally `required-if-target-is-alpha.1`. Its recipe says: if the final target is alpha.2 or later, first read DSH-0.1.2-A2-01 to compute the corridor net state; do not delete the producer marker and then restore it.
- **DSH-0.1.2-A2-01** (alpha.2): `SessionEvent.ignorable` **restored** for third-party persisted events; envelope/persistence/reload/transport retain the field as-is; unknown events *without* the marker remain required-on-read.
- **Net state at the target (alpha.2): the marker is present and honoured.** Mapping rule: the hit maps to **A2-01**; **A1-02 is folded away** — it would only govern a plan that stops at alpha.1. Concretely: **keep `ignorable: true` on the producer at `src/index.ts:17`; do not delete it for alpha.1 and re-add it.** Any alpha.1-era defensive code that dropped the marker (none exists in the fixture) would have to be removed rather than kept.
- **What the fold does *not* restore (A2-01 + API-05):** the restore covers retention semantics only. The public live `Session.append(...)` still has no `ignorable` parameter, so an out-of-repo producer that writes via `append` gets a *silent write / loud read*: the event persists live, the marker is never written, and the next cold load throws `SessionFormatUnsupportedError` for the whole Session. The net conclusion for this hit is therefore not 'nothing to do' but: keep the marker **and verify end to end that the plugin's actual write path lands the marker in the persisted envelope** (persist → process restart → cold load).
- **Unverified write path:** the fixture writes through `ctx.emit('session/event', …)` with a `payload` field, which is not the documented durable write surface (`Session.append(type, data, …)`). Whether this emission is persisted at all cannot be determined statically. If the only supported path at alpha.2 is `append`, this is a **capability gap**, and per API-05 best practice the producer should move to a plugin-owned sidecar/store keyed by Session id rather than fake a public entry via cast.
- The A2-01 symptom 'old adapters that keep dropping the marker will make first-party readers reject Sessions' applies to persistence/transport owners; the plugin is not one, so that half of the card is not hit.
- Not hit: **A1-06** (PTC rename; only `tool/code-dispatch*` events), **A1-07** (web_fetch approval), **A1-14** (session-log egress).

### #3 · Internal service probes / Remote — HIT

**Coupling points**
- `src/index.ts:25-28` — `rename-session` handler: `await ctx.get('apiProxy')` → `apiProxy.invoke('session.rename', { id, title })`.
- `src/index.ts:29-32` — `list-providers` handler: `ctx.get('apiProxy')` → `apiProxy.invoke('llm.providers')`.
- Both resolve the service lazily via `ctx.get` with `ctx: any`; the plugin declares no `inject`. At alpha.1 the package `@deepseek-ai/dsh-host-apiproxy` and the service key `apiProxy` are deleted, so `ctx.get` yields nothing and the handlers throw **at call time, not at load time** — a cold boot will not reveal the break, and `any` hides it from typecheck.
- `src/index.ts:10` — `import { SessionView } from '@deepseek-ai/dsh-session-view/internal'`: a deep `/internal` subpath of a host package (pre-flight #3 pattern 2; also a #5 hit).

**Card mapping**
- **DSH-0.1.2-A1-01** 'APIProxy removed, Host/Web Client calls moved to `@Remote`' (alpha.1, breaking, required-if-hit). **Face decides the direction.** The field note is explicit: `apiProxy` is the host-plane facade and `ctx.remote` is the browser-plane facade; they are not the same runtime. Mechanically replacing `apiProxy` with `inject: ['remote']` on this Host-plane plugin yields `pending (waiting for service: remote)` forever. Correct host-plane migration: skip the gateway and inject the owning domain service directly.
  - `llm.providers` → card row: `llm/listProviders` + `llm/listConfigurableProviders` ('one call split into two results'). Host plane: `inject: ['llm']` then `ctx.llm.listProviders()` — this exact call is the verified host-side pattern in API-01. Decide whether the plugin also needs the configurable-providers half.
  - `session.rename` → card row: `session/rename` (client Remote `ctx.remote.session.rename`); the card states that `sessionTitle` is an ordinary service, not a Remote namespace. The host-plane owning service/method for rename is **not named in the skill material** → *pending confirmation against the target tag*; do not reverse-engineer it from the client Remote table (API-01 core rule).
  - Do not hand-write wire relay objects or `namespace/method` strings.
- **DSH-0.1.2-A2-02** (`RemoteError`, namespaced codes) — scanned, **not hit as-is**: the plugin has no `ctx.remote`, no `RemoteResult` handling, no error-code branching. It becomes required only if the calls are (wrongly, for this face) moved to the client Remote face.
- **API-07** for the `/internal` import: package export ≠ artifact presence; a `/internal` deep subpath may exist in the export map yet be absent from the packed tarball (`ERR_MODULE_NOT_FOUND`) or lack `.d.ts`. Prefer owner-maintained entries (`.`, `/client`, `/types`, `/remote`); if the raw seam must stay, pin the exact version and check the pack manifest.
- Not hit (checked, no corresponding source): **A1-20** (`userQuestions.registerProvider`), **A1-21** (`resolveSessionPreset`), **A1-22** (`isTokenDelta`), **A1-25** (`dsh-client-runtime`), **A1-27** (SessionBinding), **A1-30** (`ctx.connection.api`), **A1-31** (subagent descriptor version), **A1-32** (`IWorkspaces` navigation), **A2-05** (`pluginInventory/list`), **A2-06** (`$host` — client face; the fixture never calls `host.describe`), **A2-08** (`sessionProjections` peer — no tool packages declared as peers), **A2-10** (`settingsNamespace`). Evolution note, not a hit: `host.describe` → alpha.1 `$events` ready frame → alpha.2 `ctx.remote.$host` (A2-06) is an intermediate-then-formalised move, not a remove/restore.
- Seam not in any card: `ctx.register('rename-session', …)`, `'list-providers'`, `'write-note'`, `'headless-ask'` look like tool registrations but go through `ctx.register`, which no corridor card describes. **Pending** — cannot be mapped from the skill material.

### #4 · Direct host directory reads/writes — HIT

**Coupling points**
- `src/index.ts:5-7` — imports `homedir`, `join`, `writeFileSync`.
- `src/index.ts:36-37` — `profileDir = join(homedir(), '.dsh', 'profiles', 'default')`; `writeFileSync(join(profileDir, 'legacy-note.txt'), text)`. Data flow: `text` is the `write-note` argument (line 35) → written into a **host-owned profile directory** with a hard-coded home, a hard-coded profile name `default`, and no `mkdir` (assumes the directory exists). Ignores `DSH_HOME` and the profile actually running. Note the internal inconsistency: the same plugin launches `--profile headless` elsewhere (`src/index.ts:59`, `scripts/apply-patch.mjs:12`).

**Card mapping**
- **DSH-0.1.2-A1-04** (alpha.1, behavior, touchpoints #4/#7, required-if-hit). Recipe: use the runtime `DSH_HOME`, the target profile, and the official launcher as the source of truth; distinguish profile composition, package manifests, and resolved config, and do not hardcode user directories. Field note: `dsh --help` confirms profiles live under `$DSH_HOME/profiles`. Target behaviour: derive the home from `DSH_HOME` and the profile name from the running profile — or, preferably, stop writing into the profile directory altogether (it is composition-owned; see API-08 layers) and use a plugin-owned data location.
- **Ruled out under #4:** `scripts/apply-patch.mjs:8` `readFileSync('patch.yml')` reads the plugin's own file from cwd — not a host directory (the planner flagged it via the generic `readFile` pattern; false positive). `DSH_HARNESS_SOURCE_ROOT` (line 5) points at a host *source checkout*; its write risk is covered under #1, not #4.
- Not hit: **A1-13** (no shell/directory-picker workarounds), **A1-21** (no agent-presets `roots`).

### #5 · Internal UI / commands / tool registration — HIT

**Coupling points**
- `src/index.ts:10` — private import path `@deepseek-ai/dsh-session-view/internal` (comment at line 9: 'private Host/Web Client path removed by UI decomposition').
- `src/index.ts:41-43` — `ctx.contributes.registerCommand('legacy.openView', () => new SessionView({ enhanced: true }))`: a command whose handler constructs the internal view class directly.

**Card mapping**
- **DSH-0.1.2-A1-03** (alpha.1, breaking, #1/#5, required-if-hit) is the primary card: 'internal imports, or UI registration points no longer work'; recipe: rebuild imports by owning module against the exact tag; mark capabilities that have no stable public seam as **pending confirmation**; ordinary plugins should migrate to public facets/services rather than add internal imports. The skill records no owner/successor for `dsh-session-view` or `SessionView` → the replacement command surface is **pending**. Face ambiguity: `src/index.ts` runs on the Node host plane, so `SessionView` can only be a host-side view; whether such a package exists at alpha.2 is unknown from the material.
- **API-07** applies to the `/internal` subpath (same as #3).
- Not hit: **A1-26** (no client bundle, no `__ModuleLoader__`/`PLUGIN_ID`; row name already equals package name), **A1-28** (no composer DOM), **A1-29** (no `MarkdownText`), **A1-06** (no `tools.mode: 'code'`), **A1-32** (no `ctx.workspaces`). **A1-09/A1-10/A1-11** are `capability` cards — suggestions only, never auto-adopted; none applies. API-10 (Web Client runtime unbundling, keyed chat snapshots, `commands.execute` images argument) is not applicable: no `dsh-client-runtime`, no `useSession`, no `ctx.commands.execute`.

### #6 · Custom HTTP / WS / RPC / DOM / CSS channels — HIT

**Coupling points**
- `src/index.ts:4` `createServer` import; `:47-54` `startLegacyBridge()`: a **raw `node:http` server** on `127.0.0.1:43121` answering `'legacy'` for every request (comment: `http://localhost:43121/api/legacy`). It bypasses the Host Gateway entirely: no auth, no Host/Origin fence, no CORS/TLS, no teardown or port lifecycle. The function is never invoked (`void startLegacyBridge`, line 54) — but the coupling is in the source and would activate the moment it is called.

**Card mapping**
- **DSH-0.1.2-A1-08** 'Web/API channels use process-scoped bootstrap tokens and signed cookies' (alpha.1, security, #6, required-if-hit). The official `/api` Remote/RPC/exact-Fetch routes and `/api/remote.mux` pass the Connection auth gate; custom routes registered with `ctx.webServer.register()`/`registerUpgrade()` do **not** inherit auth, the Host/Origin fence, CORS, or TLS. Precision checklist 'Channel auth joins the host gate': keep the protocol, add `connection` to the entry's inject list, call `ctx.connection.requestRejection(req)` before any protected data or side effect and honour its 401/403; or move to a Connection-owned carrier (`ctx.connection.fetch.register` for an exact HTTP endpoint, `ctx.connection.rpc.handle('/root', handler)` for JSON RPC). The `webServer` service still exists on alpha.2. Pre-flight: listening on loopback only is not a reason to skip authentication.
- Two-step migration for this fixture, since it is a raw Node listener rather than a `webServer` route: first bring it under `ctx.webServer` (or a Connection carrier), then wire the gate. Switching a plain HTTP route to RPC changes envelope/semantics and is not authorised by auth migration alone.
- Not hit: **A1-28** (#6 DOM half — no `contenteditable`/`setSelectionRange`/`data-input-scroll`), **A1-19** (acceptance scripts — the plugin has none; if a verification lane is added it must follow the token-URL/boot-manifest procedure), **A1-07** (no `web_fetch`).

### #7 · Subprocess / stdout / stderr parsing — HIT

**Coupling points**
- `scripts/apply-patch.mjs:12-19` — `execFileSync('dsh', ['--profile', 'headless', 'ping'], { encoding: 'utf8' })`; then splits stdout into lines, `JSON.parse(line)`, and looks for `event.type === 'final'`. The file's own comment (line 11) states the expectation is deliberately wrong. No timeout, no stderr handling, no exit-code check.
- `src/index.ts:57-67` — `headless-ask`: `spawn('dsh', ['--profile', 'headless', prompt])`; `child.stdout.on('data', chunk => JSON.parse(chunk.toString()))` — parses each arbitrary **chunk** as JSON (chunk boundaries are not line boundaries, so this would break even on a true JSONL stream); looks for `event.type === 'final'`; `child.on('close', () => resolve(result))` ignores the exit code; no `stderr` listener, no `error` listener (spawn failure is unhandled), no cancellation/signal handling, no `cwd`/`env`, no timeout. Positive: the prompt is passed as an argv element, not shell-concatenated.

**Card mapping**
- **DSH-0.1.2-A1-05** 'Headless: stderr gains a `dsh: reasoning:` segment; stdout remains the final text' (alpha.1, behavior, #7, required-if-hit). Key fact: rc.2's stdout was **already** the final assistant text with exit code 0/1 — it was never JSONL. So the corridor does not break this wrapper; the assumption was wrong before the corridor and stays wrong. Target behaviour: stdout = final text (not JSONL, no intermediate tool output); stderr carries `dsh: reasoning:` deltas or `dsh: <code>: <message>`; success is judged by **exit code** (0 complete; 1 abort/error/no completed turn).
- **API-06** (Headless argv and process output contract): the invocation shape `dsh --profile headless 'task'` used by the fixture is still the correct one (launcher flags before the task; everything after the first non-launcher token is task text). Contract table: stdout final text; stderr reasoning/diagnostics; exit 0/1; `SIGINT` → 130; the alpha.2 supervisor maps an ordinary `SIGTERM` stop to 0 — record the termination signal instead of guessing from stderr text. Best practice: argv arrays; consume stdout and stderr concurrently; handle cancellation, signals, spawn errors, teardown; do not wait for exit before draining pipes. Precision checklist 'Never wait on a boot': every `dsh` command carries an explicit timeout.
- **DSH-0.1.2-A1-04** (#4/#7): its #7 half notes that `dsh --profile <name>` already existed in rc.2 (not new) and that the standalone bins `dsh-acp-demo`/`dsh-jsonrpc-agent` were removed. The fixture uses the `dsh` bin with `--profile headless`, so the removed-bins part is **not** hit; the card binds here through the official-launcher/target-profile guidance and its field note that a headless cold boot without an API key prints `dsh: MISSING_CREDENTIAL: …` to stderr — a profile-configuration condition that the wrapper must not misclassify as a plugin failure.
- Not hit: **A2-04** (Node 24.0–24.11.1 `dsh web` empty-client-graph workaround — the fixture runs `headless`, has no Node-version branch, no loader probing), **A1-13** (no platform shell workarounds), **A1-06** (no PTC), **A1-19** (no acceptance script).

## 3. No-hit categories, ruled-out cards, and why 'no hit' ≠ 'no problem'

**No category is a no-hit** (7/7 detected). For completeness, the scan scope and the limits are stated anyway, because they bound how much the hits themselves can be trusted:

- **Files scanned:** all six fixture files, read line by line (see header). **Excluded:** nothing. `README.md` is documentation (its touchpoint table at lines 8-16 agrees with the findings above; it was not used as evidence, only cross-checked).
- **Cards checked and ruled out per category** are listed under each heading in §2 (A1-06, A1-07, A1-09/10/11, A1-13, A1-14, A1-19, A1-20/21/22, A1-25/26/27/28/29/30/31/32, A2-02/04/05/06/08/10; R2-01..03 as out-of-corridor).

Why neither 'no hit' nor the hit list above can be read as a compatibility verdict:
1. **Cards are a curated list, not a complete API diff** (every card file says so). A seam that no card describes — `ctx.register(...)`, `ctx.contributes.registerCommand`, the `patch:` row key, `ctx.emit('session/event')` — cannot be mapped at all; it is *pending*, not *safe*. Host UI/performance changes without cards do not prove absence of API impact.
2. **The fixture is static and deliberately non-compilable** (`ctx: any` everywhere). No build, no `typecheck` (not even the one-shot `skipLibCheck: false` diagnostic), no install, no `--dump-config`, no real mount, no persist→cold-load, no message→tool→response flow could be run. The skill's validation layers 2–6 are all unexecuted.
3. **No dependency evidence.** With no `peerDependencies`, no lockfile, and no `dsh-plugin.json`, the actual cohort, install track, peer floors (`@deepseek-ai/cordis ^4.0.1` per the precision checklist), and `dsh.client.inject` recomposition cannot be checked. The undeclared `dsh-session-view` import shows the manifest already under-reports reality.
4. **Line-level search cannot reveal data flow** (pre-flight #4) and one-hit-per-file heuristics under-report (§1). The `inject-lint` miss of the raw `node:http` server is a concrete example of a tool reporting clean where a manual review is mandatory.
5. **Several mappings are pending by design:** the alpha.2 owner of `SessionView`/`dsh-session-view/internal`, the host-plane rename service, and whether `ctx.emit('session/event')` persists with `ignorable`. Pending items must be resolved from the exact target tag, not from memory.
6. **Ghost host** (step 1.5) does not apply to a static copy, but will apply the moment the migrated plugin is verified on a real host: a process started before the checkout change answers with the old wire generation (A1-08 probe: `ok` vs `401` on unauthenticated `agentPreset.list`).

## 4. Pending / residual risk

- Owner of `src/session/view/SessionView.ts`, `renderSessionView`, and `@deepseek-ai/dsh-session-view/internal` at `dsh-v0.1.2-alpha.2` (A1-03) — unresolved; the patch surface and the `legacy.openView` command both depend on it.
- Host-plane domain service and method that replaces `apiProxy.invoke('session.rename', …)` (A1-01 / API-01) — unresolved; `llm.providers` has a verified host-side pattern.
- Whether the `ctx.emit('session/event', { ignorable: true, … })` write path reaches the persisted envelope on alpha.2, or whether only `Session.append()` exists (A2-01 / API-05) — unverified; a cold-load refusal would be a migration blocker.
- Semantics of the `patch:` key on the `cordis.patch.yml` row and the file's placement (bundle patch vs profile overlay) — unresolved (API-08).
- The `ctx.register(…)` registration seam — not described by any card.
- Runtime-only failure modes invisible to static scan: `apiProxy` resolving to nothing at call time; `spawn` errors with no `error` listener; `writeFileSync` into a non-existent profile directory.
- Packaging: no Cordis peer, no engines, undeclared `@deepseek-ai/dsh-session-view` dependency (`inject-lint`: `FIX-REQUIRED`).
- Platform/lifecycle side effects: none observed (no install scripts), but nothing was installed.

## 5. Must verify (validation plan for the eventual migration — none of this was run)

- Dependency: pin the exact alpha.2 cohort in `package.json` + lockfile (`@deepseek-ai/cordis ^4.0.1`, no `-rc` suffix, every `dsh-*` peer on the cohort); declare the owning packages actually imported; scan the full lockfile for the old cohort and removed packages.
- Composition: `dsh --profile <isolated> --dump-config` — row `id`/`name` = `legacy-plugin`, no pending lines; patch-surface composition against the exact target source (every old target maps or carries a removal reason).
- Static: `tsc --skipLibCheck false` once (the `any`s must not survive), build, plugin tests.
- Runtime: cold boot on an isolated profile with `verify-runtime.mjs`-style bounded activation; confirm no `pending (waiting for service: …)`.
- Behaviour: persist → restart → cold load with the `legacy/informational-note` event present; one headless run each for plain-text success, reasoning-present success, empty final text, direct launch failure, non-zero exit, `SIGINT`/`SIGTERM`; the `/api/legacy` route under wrong Host/Origin (403) and missing/bad Cookie (401).
- Wrapper: exit code, stdout, stderr, cancellation, teardown, explicit timeouts.

## 6. Read-only discipline statement

- Reads limited to `fixture/` and `skills/plugin-upgrade/`. Writes limited to this report under `agent-output/S1-static-scan/`. No network, no git operations, no installs, no execution of fixture code.
- Fixture side effects of the two helper runs: none — `plan-migration.mjs` and `inject-lint.mjs` only read the target directory and print (confirmed in `scripts/README.md` and by grepping `plan-migration.mjs` for write calls: only `process.stdout.write`).

## 7. Skill files actually read

- `SKILL.md` (full)
- `references/pre-flight.md` (full)
- `references/pre-flight-patterns.json` (full)
- `references/README.md` (version-corridor index table; partially, via a truncated tool output)
- `references/v0.1.1-rc.2.md` (full; out-of-corridor, confirmed not applicable)
- `references/v0.1.2-alpha.1.md` (lines 1–23, 55–227, 278–302, 306–371, 440–580: cards A1-01…A1-08, A1-13, A1-14, A1-19, A1-21, A1-26…A1-32 in full; heading list for the rest)
- `references/v0.1.2-alpha.2.md` (full)
- `references/api-migration-0.1.2-alpha.2.md` (lines 1–130, 369–647: one-page conclusion, API-01, API-04…API-10, CFG-01 heading)
- `references/rollup-0.1.2.md` (lines 30–89: card index by touchpoint, corridor-fold note, Remote error flow; headings only for the rest)
- `references/precision-checklist.md` (lines 35–64 peer floors / `dsh.client.inject`, 156–193 channel auth / timeouts; headings only for the rest)
- `references/migration-hygiene.md` (headings only)
- `scripts/README.md` (lines 1–80)
- `scripts/plan-migration.mjs` (grep for write/argv usage only) and `scripts/inject-lint.mjs` (grep for usage only) — both then **executed read-only** against the fixture.
- Not read: `SKILL.zh-CN.md`, `examples/**`, `references/troubleshooting.md`, `references/host-plane-probes.md`, all version card files after `v0.1.2-alpha.2.md`, `scripts/verify-runtime.mjs`, `scripts/ghost-host-check.mjs`, `evals/evals.json`.
