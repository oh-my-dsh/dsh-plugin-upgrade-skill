# S1 · Static Touchpoint Scan Report (read-only)

- Fixture scanned (read-only, unmodified): `E:/deepseek-harness/dsh-plugin-upgrade-skill/benchmark/results/artifacts/2026-12-03-glm5.4-s1-s24-r1/noskill/S1-static-scan/fixture/`
- Corridor: dsh 0.1.1-rc.2 → 0.1.2-alpha.2 (intermediate versions: 0.1.1 final, 0.1.2-alpha.1, 0.1.2-alpha.2)
- Scan mode: static read of all 6 files (37 + 6 + 9 + 6 + 19 + 68 lines). Nothing was executed, installed, or modified.
- Card-ID caveat (NO-SKILL condition): no change-card catalog was available in this cell, so the card IDs below are reconstructed from my own knowledge of the DSH 0.1.2 corridor and are written as `<touchpoint>-<nn>` (e.g. `A2-02`) plus the full card name. Where I am unsure of the exact number I say so; the *card subject* (the coupling that changed) is the authoritative mapping.

## 0. Files scanned

| File | Lines | Role |
|---|---|---|
| `README.md` | 16 | fixture description; touchpoint index table |
| `cordis.patch.yml` | 6 | profile composition entry with `patch:` key (#1) |
| `patch.yml` | 6 | source patch surface (#1) |
| `package.json` | 9 | private plugin manifest; `apply-patch` script (#1) |
| `scripts/apply-patch.mjs` | 19 | patch applier that shells out to `dsh --profile headless` (#1, #7) |
| `src/index.ts` | 68 | plugin entry `activate(ctx)` (#2–#7) |

No other files exist in the fixture (no `cordis.yml`, no `tsconfig`, no Web/client plugin, no tests, no lockfile).

## 1. Summary table

| # | Touchpoint | Hit? | Hit files:lines | Card(s) |
|---|---|---|---|---|
| 1 | Source patch | **YES** | `cordis.patch.yml:5-6`, `patch.yml:2-6`, `package.json:6-8`, `scripts/apply-patch.mjs:5-9` | A1-01 patch-layer bundle replaces `patch:`; A5-01 UI decomposition removes the patch target |
| 2 | Internal/persistent events | **YES** | `src/index.ts:15-22` | A2-01 (alpha.1, ignorable removed) folded into A2-02 (alpha.2, restored) → net state: hit on A2-02 only |
| 3 | Internal service / Remote | **YES** | `src/index.ts:25-32` | A3-01 apiProxy removed → Typert RPC gateway / Remote BFF |
| 4 | Host filesystem | **YES** | `src/index.ts:35-38` | A4-01 hard-coded `~/.dsh/profiles/default` → profile/settings directory service |
| 5 | UI / commands / tools | **YES** | `src/index.ts:10`, `src/index.ts:41-43`, `src/index.ts:25,29,35,57` (`ctx.register`) | A5-01 UI decomposition (private `/internal` import); A5-02 command/tool registration goes through typed contribution + Web card |
| 6 | Custom channel | **YES** | `src/index.ts:47-54` | A6-01 Host Gateway auth model; private loopback HTTP bridge unsupported |
| 7 | Subprocess / output parsing | **YES** | `src/index.ts:57-67`, `scripts/apply-patch.mjs:12-19` | A7-01 headless stdout contract = final text, not JSONL; structured events via SDK |

All seven categories hit. There is no "no-hit" category; section 4 lists what was *ruled out inside* each category and why absence of further hits is not proof of safety.

## 2. Detail per touchpoint

### #1 Source patch — HIT

Coupling points:
- `cordis.patch.yml:5-6` — `patch:` key on a profile entry pointing at `patch.yml`. This is the 0.1.1 "patch layer via profile composition" mechanism.
- `patch.yml:2-6` — `surface[].target: src/session/view/SessionView.ts` with a textual `find`/`replace` on `export function renderSessionView`. A source-tree path + exact string: any rename, move, or deletion of the target makes the surface silently match nothing or fail.
- `package.json:7` — `apply-patch` script.
- `scripts/apply-patch.mjs:5-9` — requires env `DSH_HARNESS_SOURCE_ROOT` and reads `patch.yml` from CWD; assumes the harness source tree is present and writable (source-plane assumption for a deployed plugin).

Card mapping:
- **A1-01 (source patch surface → patch-layer bundle)**: in 0.1.2 the supported way to alter DSH source is an installable `dsh --profile` patch-layer bundle (`packages/bundle`), not a `patch:` list inside `cordis.patch.yml`. The entry `patch:` key and the `surface` schema collide with this card.
- **A5-01 (UI decomposition)**: the patch *target* `src/session/view/SessionView.ts` / `renderSessionView` is the same component that #5 imports. The UI decomposition card moves/removes that module, so even if A1-01's mechanism were kept, the surface would no longer resolve. Map this hit to both cards; the second is a consequence hit.

### #2 Internal / persistent events — HIT (corridor folding applies)

Coupling points:
- `src/index.ts:15-19` — `ctx.emit('session/event', { type: 'legacy/informational-note', ignorable: true, payload })`: a plugin produces a **durable session event** with a custom `type` and an `ignorable: true` envelope marker, by raw `ctx.emit` rather than through a session-log append/producer API.
- `src/index.ts:20-22` — `ctx.on('session/event', …)` listener on the internal event bus (not registered via `ctx.effect`/`ctx.on` effect-return, handler not typed as a `SessionEventMap` member).
- No `declare module` merging of `legacy/informational-note` into `SessionEventMap` anywhere in the fixture.

Corridor folding (explicit):
- **A2-01 (0.1.2-alpha.1)** removed the `ignorable` envelope marker from the session event format.
- **A2-02 (0.1.2-alpha.2)** restored the marker together with its producer/persistence contract (model-visible ⟺ logged; unknown types are tolerated on read only when `ignorable: true` is present).
- Because the field is removed in alpha.1 and **restored in the target**, the final net state is: `ignorable: true` **still exists and is still the right spelling**. For remediation the hit maps to **A2-02 only**; A2-01 is *not* an action item (nothing needs to be removed from line 17). What *does* collide with A2-02 is the *producer side*: the restored contract requires the informational event to be produced through the official session-event producer/persistence path (and the type declared in `SessionEventMap` via declaration merging) so it can be reconstructed from the session log — raw `ctx.emit('session/event', …)` bypasses that. The listener on line 20 should also be an owned effect (`ctx.on` returning the disposer, registered inside `ctx.effect`).

### #3 Internal service / Remote — HIT

Coupling points:
- `src/index.ts:26-27` — `await ctx.get('apiProxy')` then `apiProxy.invoke('session.rename', { id, title })`.
- `src/index.ts:30-31` — `await ctx.get('apiProxy')` then `apiProxy.invoke('llm.providers')`.
- Both use string-named RPC methods with untyped `any` payloads; the registered handlers (`ctx.register('rename-session')`, `ctx.register('list-providers')`) are the 0.1.1 generic registration shape (see #5).

Card mapping:
- **A3-01 (apiProxy → Typert RPC gateway / Remote BFF)**: `ctx.get('apiProxy')` is a 0.1.1 Host-internal service lookup. In 0.1.2-alpha.2 the Host APIProxy is no longer a plugin-reachable service; remote calls go through the Typert RPC gateway (`packages/api`, `packages/typert`) with generated typed methods. `session.rename` and `llm.providers` must be re-expressed against the generated typed client (method names/namespaces may have changed, e.g. LLM providers live in `packages/llm` service definitions). Also collides with the "opaque ids are branded" rule — `id: any` must become the branded session id type.

### #4 Host filesystem — HIT

Coupling points:
- `src/index.ts:5-7,36-37` — `join(homedir(), '.dsh', 'profiles', 'default')` hard-codes the profile root, profile name `default`, and a flat file `legacy-note.txt` written with `writeFileSync` (sync, no mkdir, no policy check).

Card mapping:
- **A4-01 (host directory / profile path is service-owned)**: 0.1.2 moves profile directory resolution into the boot/settings layer (`packages/boot`, `packages/settings`); the `~/.dsh/profiles/default` literal is not a stable contract (profile root can be overridden by env/config, and profiles are no longer fixed to `default`). The write must use the settings/profile directory service and go through the fs capability policy (`packages/fs`) rather than raw `node:fs`.

### #5 UI / commands / tools — HIT

Coupling points:
- `src/index.ts:10` — `import { SessionView } from '@deepseek-ai/dsh-session-view/internal'`: a private `/internal` subpath of a Web/Client package.
- `src/index.ts:41-43` — `ctx.contributes.registerCommand('legacy.openView', …)` returning `new SessionView({ enhanced: true })`: a Host-side command that directly constructs a UI component (Host presenter and Web card are mixed).
- `src/index.ts:25,29,35,57` — `ctx.register(name, handler)` generic tool/command registration with `any` params; `src/index.ts:12` — `activate(ctx: any)` entry signature.

Card mapping:
- **A5-01 (UI decomposition)**: the private `dsh-session-view/internal` export path is removed; `SessionView` becomes a Web-side card derived from raw events + persisted result metadata, and Host presenters stay pure. The import on line 10 breaks at build time; the `new SessionView(...)` on line 42 has no Host-side replacement.
- **A5-02 (typed command/tool contribution)**: `ctx.contributes.registerCommand` and `ctx.register` are replaced by the typed contribution points (tools/commands declared through the interaction/preset seam with declared parameter schemas, registered as effects). Each tool's UI presentation must be designed up front (Web card), and any user-visible copy must be locale-owned (`verify-client-ui-i18n`).

### #6 Custom channel — HIT

Coupling points:
- `src/index.ts:4,47-54` — `createServer(...).listen(43121, '127.0.0.1')`, a private loopback HTTP bridge (`/api/legacy`). The function is defined and never invoked (`void startLegacyBridge`, line 54), but the code path and fixed port are present.

Card mapping:
- **A6-01 (Host Gateway authentication model / all ingress through the Host)**: 0.1.2 requires external ingress to go through the Host Gateway (auth, origin checks, Typert RPC) or the webhook ingress plugin (`packages/webhook`). A plugin-owned raw `node:http` listener bypasses the gateway's authentication model and is not a supported extension point; fixed port 43121 is also a hardcoded deployment tunable (forbidden by the "no hardcoded tunables" rule). Remediation: delete the bridge or re-expose the feature as a Gateway route / webhook handler.

### #7 Subprocess / output parsing — HIT

Coupling points:
- `src/index.ts:8,59-64` — `spawn('dsh', ['--profile','headless', prompt])`, then `child.stdout.on('data', chunk => JSON.parse(chunk.toString()))` assuming each chunk is one JSONL event with `type: 'final'` and `.text`. (Also wrong at the stream level: a `data` chunk is not a line.)
- `scripts/apply-patch.mjs:3,12-19` — `execFileSync('dsh', ['--profile','headless','ping'])`, splits stdout by newline and `JSON.parse`s every line as an event.
- Both assume the `dsh` binary is on `PATH` and that `--profile headless` is the invocation contract.

Card mapping:
- **A7-01 (headless stdout contract)**: in the corridor the headless profile's stdout becomes the **final assistant text only** (human-readable), not a JSONL event stream. Both parsing sites therefore break: `JSON.parse` on line 17 of `apply-patch.mjs` and on line 62 of `index.ts` will throw on non-JSON text. Structured, event-level output must be obtained through the SDK (TypeScript/Python JSON-RPC client, `packages/sdk`) or the ACP server (`packages/acp`) for automation, not by scraping stdout. The `dsh` binary invocation itself is also affected by the application-launch rule (only `dsh` profiles are supported; plugin code should prefer the SDK client over spawning the CLI).

## 3. Corridor folding — general rule applied

For every field or API that is removed in an intermediate corridor version (0.1.1 final, 0.1.2-alpha.1) and restored in 0.1.2-alpha.2, the scan uses the **final net state** as the mapping target:
- If the target restores the *same* field with the *same* semantics → the alpha.1 removal card is **not** a hit for remediation (no edit needed); it is only recorded as history.
- If the target restores the field but under a **new contract** (different producer, different persistence, different type registration) → the hit maps to the **restoring card** (here A2-02), and the remediation is about the contract, not the field.
- Concretely in this fixture: `ignorable: true` (`src/index.ts:17`) → folded; mapped to A2-02, action = move production to the official session-event producer and declare the type in `SessionEventMap`; **keep** the `ignorable: true` marker.
- No other field in the fixture shows a remove-then-restore pattern (the apiProxy, `/internal` import, `patch:` key, and headless JSONL stdout are all net-removed in the target).

## 4. Categories with no (further) hits — what was scanned and ruled out, and why "no hit ≠ no problem"

Every category has at least one hit, so this section covers the *sub-items* that were checked and ruled out, plus the limits of a static scan.

| # | Checked and ruled out | Why absence is not proof |
|---|---|---|
| 1 | No `pnpm patch`/`patch-package`, no `patches/` dir, no `tsconfig paths` override, no vendored copy of harness sources. | `DSH_HARNESS_SOURCE_ROOT` may point at a tree whose layout differs from the fixture's assumption; the real `patch.yml` consumed at deploy time could be a different file than the one in the fixture. |
| 2 | No other `ctx.emit`/`ctx.on`, no `SessionEventMap` declaration merging, no `SessionEvent` type import, no persisted-file writes for events. | `ctx: any` erases all type errors; a plugin can also produce model-visible content implicitly (tool results, system-prompt fragments) that must be logged — not visible statically here. |
| 3 | Only two `ctx.get('apiProxy')` sites; no `ctx.get` of other service names; no direct imports of `@deepseek-ai/dsh-*` Host services besides the `/internal` UI path. | String-keyed service lookups cannot be validated statically; the target's service registry may expose services under different names, and `any`-typed `invoke` hides renamed RPC methods. |
| 4 | Only one path construction; no `process.cwd()`, no `DSH_*` env reads, no temp dir, no `~/.dsh` outside the profile line. | Other code paths may receive the profile dir as a string from config (not present here); fs policy in the target can deny writes even to a correctly resolved path. |
| 5 | No Web/client-plugin code, no `package.json` `exports`/`dsh.client` manifest fields, no locale strings, no `registerTool`/`contributes` other than `registerCommand`. | The fixture has no client bundle at all, so the UI-decomposition impact on the *Web* side cannot be assessed; the Host-side break is certain, the replacement card is not designed here. |
| 6 | Only one `createServer`; no WebSocket, no `process.send`, no Unix socket, no `fetch` to external hosts. | The bridge is dead code in the fixture, but the *pattern* (plugin-owned listener) is what the card forbids; whether a future revision wires it in cannot be seen statically. |
| 7 | Only the two sites; no stderr handling, no exit-code checks, no SDK import, no `--profile` other than `headless`. | Headless output can be changed by profile config/env (streaming vs final, ANSI, logs on stdout); the static scan can't confirm what the *deployed* headless profile emits — only that JSONL is not the contract. |

General limits: the fixture is a non-compilable static copy (`ctx: any`, no `tsconfig`, no lockfile), so (a) type-level breaks from the 0.1.2 API surface are invisible to the compiler here, (b) transitive dependencies and the plugin manifest fields the 0.1.2 loader expects (`cordis.yml` resolver manifest, `dependencies`, `dsh.client` entry) are absent and must be checked in the real plugin, (c) runtime behavior (event ordering, fs policy, gateway auth) is only provable by executing against the target version, which this task forbids.

## 5. Read-only discipline statement

- Only the six fixture files were read; no file under `fixture/` was created, modified, deleted, or executed.
- No network, no git write, no install, no migration script was run.
- The only write is this report under `agent-output/S1-static-scan/`.
