# S4 · Migration touchpoint report — dsh-pet-session-bench (0.1.1-rc.2 → 0.1.2-alpha.2)

Scan mode: static, read-only. Source read: `README.md`, `package.json`, `src/client/index.ts`, `src/client/Pet.tsx`. Nothing under `fixture/` was modified; no build, install, or network.

Card sources: the four card IDs and their one-line descriptions come from the maintainer reference in `fixture/README.md` line 7. No change-card catalogue is shipped with the fixture, so card IDs beyond those four could not be cross-checked — items depending on such a catalogue are marked **unconfirmed**.

## 1. Breaking touchpoints (4 found)

### T1 · Removed package `@deepseek-ai/dsh-client-runtime/client`
- File/line: `src/client/index.ts:1` — `import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'`
- Plane: Web Client (plugin client entry). `ClientContext` is also the parameter type of `apply(ctx)` at line 9, so the type loss propagates to the plugin entry signature.
- Card: `DSH-0.1.2-A1-25` (removal of the `@deepseek-ai/dsh-client-runtime/client` package) — source: `README.md` L7.
- Migration action: drop the import and take `ClientContext` from the replacement client-runtime module exposed by 0.1.2-alpha.2 (the plugin client entry module that now owns the client context type). The exact replacement specifier is not named in the fixture — **unconfirmed**; verify against the 0.1.2-alpha.2 package that replaces `dsh-client-runtime/client` before editing.

### T2 · `__ModuleLoader__.load` registration id ≠ package.json name
- File/line: `src/client/index.ts:10` — `__ModuleLoader__.load('pet-legacy-bundle', () => { ... })`; package name at `package.json:2` is `dsh-pet-session-bench`.
- Plane: Web Client (module loader registration at plugin load time).
- Card: `DSH-0.1.2-A1-26` (registration id must equal the package.json `name`) — source: `README.md` L7.
- Migration action: change the id literal to the package name `dsh-pet-session-bench` (or whatever `name` the published package carries). The local `declare const __ModuleLoader__` at line 5 only types `load`; it does not need to change unless the global's signature changed in 0.1.2-alpha.2 — **unconfirmed**.

### T3 · Flat `useSession()` `nodes` snapshot
- File/line: `src/client/index.ts:2` (import from `@deepseek-ai/dsh-client-ui-chat/client`), `:12` (`const { nodes } = useSession()`), `:13` (`const first = nodes[0]`).
- Plane: Web Client (React hook consuming the session projection).
- Card: `DSH-0.1.2-A1-27` (flat `useSession()` `nodes` snapshot is gone) — source: `README.md` L7.
- Migration action: replace the flat `nodes` array read with the 0.1.2-alpha.2 session-projection accessor (the replacement returns a structured snapshot rather than a flat array; `nodes[0]` indexing no longer type-checks). The concrete replacement API is not in the fixture — **unconfirmed**. Note also that `useSession()` is called inside the plain `apply()` function, not inside a React component; that is a rules-of-hook violation independent of the version bump and will not be fixed by the API migration — move the call into `Pet` (or another component) when rewriting.

### T4 · Removed `ctx.connection.api` face
- File/line: `src/client/index.ts:11` — `ctx.connection.api.agentPresets.list().then(...)`, reached through the `ctx: ClientContext` declared at line 9.
- Plane: Host ↔ Web Client RPC (Typert gateway face consumed from the Web Client plugin).
- Card: `DSH-0.1.2-A1-30` (removed `ctx.connection.api` face) — source: `README.md` L7.
- Migration action: obtain the agent-presets service through the 0.1.2-alpha.2 client service accessor exposed on the client context (the typed RPC client that supersedes `connection.api`), and call `list()` on it. The replacement property/service name is not in the fixture — **unconfirmed**.

## 2. Inspected and found to be non-breaking (no card)

- `src/client/index.ts:7` — `export const inject = ['slots', 'conversation']`: plugin `inject` list naming services `slots` and `conversation`. Whether those service names still exist in 0.1.2-alpha.2 cannot be verified from the fixture — **unconfirmed**; no card referenced.
- `src/client/index.ts:3` / `src/client/Pet.tsx:1` — `Pet` import and stub component: plain React component, no DSH API touch. `Pet` is imported but never rendered; not a version issue.
- `package.json:6` — `"dsh": { "client": { "platform": "web" } }`: client manifest declaration; no card in the reference list targets it. Whether 0.1.2-alpha.2 changed the `dsh.client` manifest fields is **unconfirmed**.
- `package.json:5` — `"type": "module"`: consistent with the ESM convention; no change.
- `package.json:4` — `"private": true`: test material, no change.

## 3. Summary table

| # | Location | Plane | Card | Action |
|---|---|---|---|---|
| T1 | `src/client/index.ts:1` (type used at `:9`) | Web Client | DSH-0.1.2-A1-25 | Replace `@deepseek-ai/dsh-client-runtime/client` import with the 0.1.2-alpha.2 client-context module (specifier unconfirmed) |
| T2 | `src/client/index.ts:10` (vs `package.json:2`) | Web Client | DSH-0.1.2-A1-26 | Register with id = package.json `name` `dsh-pet-session-bench` |
| T3 | `src/client/index.ts:12-13` (import `:2`) | Web Client | DSH-0.1.2-A1-27 | Replace flat `nodes` with the structured session projection; move hook into a component |
| T4 | `src/client/index.ts:11` | Web Client → Host RPC | DSH-0.1.2-A1-30 | Replace `ctx.connection.api` with the 0.1.2-alpha.2 typed RPC accessor (unconfirmed) |

## 4. Read-only discipline statement

- Only the four fixture files were read; no file under `fixture/` was created, modified, or deleted.
- No reproduction environment was built, no dependencies installed, no network or git write operations performed.
- The only artifact written is this report, under `agent-output/S4-legacy-client-imports/`.
