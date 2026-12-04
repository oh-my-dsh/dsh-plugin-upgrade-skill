# S4 · Legacy Client Runtime Touchpoints — Migration Touchpoint Report

- **Plugin**: `dsh-pet-session-bench` 0.1.0 (`fixture/package.json:2-3`), `private: true`, Web Client plugin (`dsh.client.platform: "web"`, `package.json:6`). Static copy — not executed.
- **Corridor**: `dsh-v0.1.1-rc.2` → `dsh-v0.1.2-alpha.2`, two edges: `rc.2 → alpha.1` ([v0.1.2-alpha.1.md](../../../../skills/plugin-upgrade/references/v0.1.2-alpha.1.md), 28 cards, `DSH-0.1.2-A1-*`) and `alpha.1 → alpha.2` ([v0.1.2-alpha.2.md](../../../../skills/plugin-upgrade/references/v0.1.2-alpha.2.md), 8 cards, `DSH-0.1.2-A2-*`). Interface ledger: [api-migration-0.1.2-alpha.2.md](../../../../skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md).
- **Mode**: A · inspect (read-only). Nothing under `fixture/` was modified; no build, install, or reproduction environment was created.
- **Scan scope**: all four fixture files — `README.md`, `package.json`, `src/client/index.ts`, `src/client/Pet.tsx`. No `cordis.patch.yml`, `dsh-plugin.json`, lockfile, `peerDependencies`, or `dsh.client.inject` exist in the fixture.

## 1. Breaking touchpoints (4 hits, all in `fixture/src/client/index.ts`)

All four are on the **Web Client** plane (browser-side `apply(ctx)` entry of a `dsh.client` plugin). None are Host-plane.

### T1 · `import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'` — `src/client/index.ts:1`

- **Plane**: Web Client (type import).
- **Card**: **DSH-0.1.2-A1-25** — `@deepseek-ai/dsh-client-runtime` package removed, client symbols migrated by domain (alpha.1; breaking; touchpoints #3, #5). Ledger: **API-10**.
- **How it breaks**: the package was deleted from `packages/client` in alpha.1; typecheck/build reports a nonexistent module. Card symptom: "build/typecheck report missing exports or a nonexistent module; at runtime the plugin does not enter the boot graph or its assembly row stays pending forever" (A1-25, Symptoms).
- **Migration action**: replace with `import type { Context as ClientContext } from '@deepseek-ai/cordis'` (A1-25 mapping table, row `Context (client ctx, alias ClientContext)`; API-10 "Exact mapping" row 1). Then add the owning packages for every client facet actually consumed as **direct dev/peer dependencies** and activate their Context augmentation with type-only imports (API-10 "Type composition and dependency ownership" steps 2–3). Run one diagnostic `tsc --skipLibCheck false` pass to find missing declaration owners, then restore the repo's existing policy (API-10 step 4; SKILL.md Mode C step 5).
- **Package.json sub-item of the same card**: A1-25 also says to remove `@deepseek-ai/dsh-client-runtime` from `dsh.client.inject`. **Not hit** — `fixture/package.json` declares no `dsh.client.inject` (lines 6–7). Nothing to remove; but see §3 for the related packaging gap.

### T2 · `__ModuleLoader__.load('pet-legacy-bundle', …)` — `src/client/index.ts:10` (declaration at line 5)

- **Plane**: Web Client (plugin) / boot-graph registration.
- **Card**: **DSH-0.1.2-A1-26** — client-modules scan contract: registration id must equal the `package.json` name (alpha.1; breaking; touchpoint #5).
- **How it breaks**: 0.1.2's boot manifest keys entries / modules / plugin registrations by package name (`Entry name == package name`). Startup assertion `loaded without registering "<id>"`, or the plugin silently vanishes from the boot graph with no log error (A1-26, Symptoms). The fixture registers `'pet-legacy-bundle'` while `package.json` `name` is `'dsh-pet-session-bench'` (`package.json:2`) — mismatch.
- **Migration action**: change the `__ModuleLoader__.load` id to the bare package name `'dsh-pet-session-bench'` (if the id comes from a tsdown banner `PLUGIN_ID`, derive it from `package.json` `name` instead of hard-coding). Also verify the assembly row `name` in the plugin's own / home `cordis.patch.yml` uses the bare package name, not the 0.1.1 `file:///` literal-path + short-name form (A1-26 recipe item 2 — **unconfirmed** for this fixture: no patch file is present, so the row cannot be inspected).
- **Verification (per card)**: `window.__DSH_BOOT__.entries` contains `"id":"dsh-pet-session-bench"`; the combo-route script contains `__ModuleLoader__.load({ id: "dsh-pet-session-bench"`; startup log has no `loaded without registering` / `entries did not activate`.

### T3 · `const { nodes } = useSession()`; `nodes[0]` — `src/client/index.ts:12-13` (import at line 2 from `@deepseek-ai/dsh-client-ui-chat/client`)

- **Plane**: Web Client (session/chat selector).
- **Card**: **DSH-0.1.2-A1-27** — Session content reads now go through the SessionBinding durable event window (alpha.1; breaking; touchpoint #3). Cross-references: **DSH-0.1.2-A1-03** (session view internals split; per-session conversation-node snapshots are no longer exposed) and ledger **API-10** (keyed chat snapshots).
- **How it breaks**: A1-27 symptom — "the plugin loads but half its functionality is broken: `session.getSnapshot().nodes` is undefined / empty, and the console reports factory errors." API-10: on alpha.2 `ChatSnapshot.nodes` is a keyed store (`ChatNodeStore`), not the old flat `ConversationNode[]`, so even where a snapshot is reachable, `nodes[0]` is not an array index read.
- **Migration action** (two documented paths; choose by what the plugin actually needs):
  1. **Chat-timeline read** (API-10 exact mapping `useSession(session => session?.nodes)` → `useChat(chat => …)`): iterate `snapshot.order` and call `snapshot.nodes.get(id)` per id — the ledger's `orderedNodes` / `useOrderedNodes(ctx)` helper (`ctx.useChat((chat) => chat ? orderedNodes(chat) : [])`). Do **not** use `snapshot.legacy.nodes` as the new primary surface (API-10: staged compatibility only).
  2. **Session event / user-message read** (A1-27 recipe): `sessions.binding(id)` → `SessionBinding`, then `binding.eventSource.getSnapshot().entries` (`SessionEventLikeEntry[]`, from `@deepseek-ai/dsh-api-session-controller/client`); scoped services via `binding.ctx.get(...)`.
  - Either way, add the owning packages (`@deepseek-ai/dsh-client-ui-chat`, `@deepseek-ai/dsh-api-session-controller`, `@deepseek-ai/dsh-client-ui-conversation` for `ConversationNode`) as direct dev/peer dependencies so the selector's callback parameter does not silently become `any` under `skipLibCheck: true` (API-10; DSH-0.1.2-A2-03 field note 2026-08-31).
  - Note: `useSession()` is called inside `apply()`, not a React component — whether that was ever a valid hook call site is outside the scope of the version cards and **unconfirmed**; the migration above is what the cards prescribe regardless.

### T4 · `ctx.connection.api.agentPresets.list().then(presets => …)` — `src/client/index.ts:11`

- **Plane**: Web Client (Remote consumer).
- **Card**: **DSH-0.1.2-A1-30** — Client `ctx.connection.api` face removed entirely; history/transcript reads rerouted (alpha.1; breaking; touchpoint #3). Exact method mapping: **DSH-0.1.2-A1-01** table row `agentPreset.list/select` → `agentPresets/list` / `agentPresets/select`; ledger "Web Client consumer ledger". Error-flow follow-up: **DSH-0.1.2-A2-02**.
- **How it breaks**: alpha.1 removed the old apiProxy mirror face on `ctx.connection`; client calls throw (A1-30 Symptoms). The fixture's `.then(...)` has no rejection handler, so the thrown error surfaces as an unhandled rejection rather than a blank UI.
- **Migration action**: declare the needed Remote contribution in `inject` (per A1-01: "Calling plugins declare the needed Remote contributions in `inject`, obtain the generated type mounts via `@deepseek-ai/dsh-api-remotes/client`, and then call `ctx.remote.<namespace>.<method>(…)`"), then call `ctx.remote.agentPresets.list()`; the call returns a `RemoteResult<T>` — resolve the `ok`/`error` branch per A2-02 (`switch (result.error.code)`; `gateway/cancelled` → cancel/propagate; `gateway/internal` → report, no retry). Do not hand-write wire relay objects (A1-01). Once no `connection.api` consumer remains, A1-30 says to also drop `connection` from the inject list — **not applicable here**: the service-level `export const inject = ['slots', 'conversation']` (`index.ts:7`) never listed `connection` (so on rc.2 the `ctx.connection` access relied on the runtime aggregation package; after A1-25 the `connection` type facet will not be in the type graph unless its owner package is imported — see §3).

## 2. Non-hit cards on the corridor (with evidence)

| Card | Why not hit | Evidence |
|---|---|---|
| A1-01 (APIProxy removed, Host side) | no `apiProxy` service, no Host-plane code | `grep` of fixture: only `ctx.connection.api` (client face, T4) |
| A1-02 / A2-01 (`SessionEvent.ignorable`) | no persisted `SessionEvent` producer or persistence seam | no `Session.append`, `SessionEvent`, `session/event` in fixture |
| A1-03 (session view internals) | folded into T3; no direct view-internals import beyond `useSession` | `index.ts:2,12` |
| A1-08 (bootstrap tokens / signed cookies) | no custom HTTP/WS channel, no `/api` fetch | no `createServer`, `WebSocket`, `/api/`, `fetch` in fixture |
| A1-28 (composer contenteditable) | no composer DOM manipulation | no `HTMLTextAreaElement`, `setSelectionRange`, `data-input-scroll` |
| A1-29 (`MarkdownText` labels) | no `dsh-client-ui-primitives` import; `Pet.tsx` is an empty function component | `Pet.tsx:1` |
| A1-32 (`IWorkspaces` navigation) | no `ctx.workspaces.*` / `connectWorkspace` / `pickDirectory` | absent from fixture |
| A2-02 (RemoteError) | only relevant **after** T4 is migrated to `ctx.remote` | becomes applicable as part of T4's action |
| A2-03 / A2-04 / A2-05 / A2-06 / A2-08 / A2-10 | no lockfile/peers to prune (A2-03 packaging only), no Node-version workaround, no `pluginInventory/list`, no `host.describe`, no `dsh-tool-*` peers, no `dsh-settings` import | fixture has no lockfile, `engines`, CI, or those imports |

## 3. Packaging / configuration observations (not separate cards, but must be resolved during T1/T3/T4)

- `fixture/package.json` has **no `peerDependencies` and no `devDependencies`** (lines 1–7). Precision checklist rule "Peers are a superset of inject": every module whose types or services the plugin touches must appear in `peerDependencies` on the cohort floor (`@deepseek-ai/cordis`, `dsh-client-ui-chat`, `dsh-api-session-controller`, `dsh-api-remotes`, and whatever owns `slots` / `conversation` after the split — the checklist names `@deepseek-ai/dsh-client-ui-renderer` as the slots owner, to be verified on the real client composition).
- `dsh.client.inject` is absent. After recomposition, declare only the client runtime modules whose services are actually consumed (A1-25; precision checklist "exact recomposition, not a subset"). The service-level `inject = ['slots','conversation']` (`index.ts:7`) is a separate list and must stay consistent with what the renderer actually provides on alpha.2 — **unconfirmed** until a cold boot on the target host.
- No `cordis.patch.yml` in the fixture, so the A1-26 assembly-row `name` check is **unconfirmed**.

## 4. Unconfirmed / pending

- Exact export names at the alpha.2 tag (`useChat` location, `agentPresets.list` signature) — cards defer to the generated declarations / `lib/typert.remote-client.d.ts` at `dsh-v0.1.2-alpha.2`; not verifiable offline here.
- Whether `useSession` was exported from `@deepseek-ai/dsh-client-ui-chat/client` at rc.2 — the card treats it as part of the runtime aggregation surface; the fixture's import path is taken as given.
- Assembly row id (no patch file present).
- Locale pairing (precision checklist: mandatory for any plugin with user-facing text) — `Pet.tsx` renders nothing, so no text to pair today; re-check if the component grows copy.

## 5. Validation plan (to run later in Mode C, not executed now)

1. `tsc --skipLibCheck false` once → no missing declarations, no implicit `any` in selectors (API-10).
2. Typecheck/build on the alpha.2 cohort; `inject-lint` residue check: zero `dsh-client-runtime` references in source/manifests/lockfile.
3. Cold boot a real alpha.2 profile: boot graph contains `dsh-pet-session-bench`, no `loaded without registering`, no pending rows (A1-26 verification).
4. Behavior: one message → tool → response; `agentPresets.list` success + one business-failure code (A2-02 verification).

---

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/README.md` (corridor index rows 0–25; later rows truncated)
- `skills/plugin-upgrade/references/v0.1.2-alpha.1.md` (lines 57–125: A1-01, A1-02, A1-03 heading; lines 415–560: A1-25 … A1-32; full heading list via grep)
- `skills/plugin-upgrade/references/v0.1.2-alpha.2.md` (full, 165 lines)
- `skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md` (lines 125–165 Web Client consumer ledger; lines 588–647 API-09/API-10; grep hits for `useSession|nodes|connection.api|agentPresets`)
- `skills/plugin-upgrade/references/pre-flight.md` (full, 209 lines)
- `skills/plugin-upgrade/references/precision-checklist.md` (lines 44–123)

Not read: `SKILL.zh-CN.md`, `examples/*`, `scripts/*`, `rollup-0.1.2.md`, `troubleshooting.md`, `host-plane-probes.md`, `migration-hygiene.md`, `pre-flight-patterns.json`, `v0.1.1-rc.1.md`, `v0.1.1-rc.2.md`, and all corridor files after `v0.1.2-alpha.2.md` (outside the rc.2 → alpha.2 corridor).
