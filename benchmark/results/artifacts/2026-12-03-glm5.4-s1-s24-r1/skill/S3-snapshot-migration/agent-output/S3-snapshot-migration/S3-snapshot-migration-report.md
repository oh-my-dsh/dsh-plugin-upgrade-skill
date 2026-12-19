# S3 · Snapshot Read-Surface Migration Assessment — `@demo/dsh-bench-pet`

> Mode A (inspect, read-only). No file under `fixture/` or `skills/` was modified; nothing was installed, built, or executed against a host. Every claim below is tied to a fixture line and to a card in `skills/plugin-upgrade/references/`.

## 0. Identity and corridor

| Item | Value |
|---|---|
| Plugin | `@demo/dsh-bench-pet` 0.1.0 (`fixture/package.json:2-3`), Web Client plugin, pixel pet in the session-header `actions` slot |
| From → to | `dsh-v0.1.1-rc.1` → `dsh-v0.1.2-alpha.2` (three edges, connected by `from → to` in `references/README.md`) |
| Edge 1 | rc.1 → rc.2 · `v0.1.1-rc.2.md` · 3 cards `DSH-0.1.1-R2` (image refs, `read_image`, Files API) — **no hit** for this plugin |
| Edge 2 | rc.2 → alpha.1 · `v0.1.2-alpha.1.md` · 28 cards `DSH-0.1.2-A1` — the breaking edge for this plugin |
| Edge 3 | alpha.1 → alpha.2 · `v0.1.2-alpha.2.md` · 8 cards `DSH-0.1.2-A2` + API ledger `api-migration-0.1.2-alpha.2.md` — fixes the final read shape |
| Baseline | not collected (no install/build allowed in this brief; fixture README says it cannot be run) |
| Manifest shape | `package.json` has **no** `dependencies` / `peerDependencies` / `devDependencies`; the declared cohort cannot be read from the fixture (gap, see §5) |

Net-state check across the corridor: nothing that is removed on alpha.1 is restored on alpha.2 for the surfaces this plugin touches (`SessionEvent.ignorable` is restored by A2-01 but is irrelevant here). The one alpha.1 → alpha.2 reversal that matters for planning is **not** a field restoration: the alpha.1 field note in A1-03 recommends `views.get('chat')?.legacy` as a staging projection, while API-10 / rollup R-11 state that on alpha.2 `legacy.nodes` must not be the primary data surface for an alpha.2-only plugin. See §3.

## 1. Surfaces that break on 0.1.2-alpha.2 (with source location)

### B1 · `dsh.client.inject` still declares the removed `dsh-client-runtime` — `package.json:8`

- **What breaks**: `@deepseek-ai/dsh-client-runtime` was deleted from `packages/client` in alpha.1. A leftover declaration in `dsh.client.inject` is a runtime phantom dependency: the assembly row never enters the boot graph / stays pending, usually without an explicit error. The pet simply does not appear.
- **Card**: **DSH-0.1.2-A1-25** (`@deepseek-ai/dsh-client-runtime` package removed); reinforced by API-10 step 1 and precision-checklist "`dsh.client.inject` is an exact recomposition, not a subset".
- **Post-migration form**: remove `dsh-client-runtime`; list only packages that actually provide a runtime service the plugin consumes. From the plugin's product shape (mounts into a host slot point owned by `ui-conversation`, registers dictionaries through `ctx.locale`, calls `ctx.slots`):

  ```json
  "dsh": {
    "client": {
      "platform": "web",
      "inject": ["dsh-client-ui-renderer", "dsh-client-ui-conversation", "dsh-client-locale"]
    }
  }
  ```

  - `dsh-client-ui-conversation`: declares the `conversation.session.header.actions` slot the pet registers into (`src/client/index.ts:9-10, 40`).
  - `dsh-client-locale`: provides the `locale` service consumed at `src/client/index.ts:36`.
  - `dsh-client-ui-renderer`: **candidate** owner of the `slots` service after the split (precision-checklist: "the slots service lives in `ui-renderer`"). Must be confirmed against the target host's module table before it is committed — do not add `ui-slots` here: the plugin imports `PropsRuntime`/`PropsLocale`/`LocaleNamespaceMap` from `dsh-client-ui-slots` as **types only** (`Pet.tsx:7`, `index.ts:14`), and a type-only import is not a runtime module edge.
- **Verify**: `dsh --profile <p> --dump-config` shows the row with nothing pending; cold boot shows this plugin in the boot graph with no pending rows (A1-25 verification).

### B2 · Client half is declared under a top-level `"client"` key, not `dsh.client` — `package.json:6-9`

- **What breaks**: since the 0811 baseline client-modules enumerates packages **only** by a `dsh.client` declaration; a package without it never enters the browser plugin roster, so the client UI is absent with no Node-half error. On alpha.2 the boot manifest is keyed by `package.json#name` and the `__ModuleLoader__.load` registration id (A1-26), which presumes the `dsh.client` declaration.
- **Cards**: **DSH-0.1.1-R1-03** (client-modules scans only packages declaring `dsh.client`) and **DSH-0.1.1-R1-02** (`dshClient` merged into `dsh.client`); enforced on the target by **DSH-0.1.2-A1-26**. Note: R1-02/R1-03 sit on the rc.8 → rc.1 card, i.e. before the stated `from`; they are cited because the fixture has not adopted them yet, not because the corridor re-introduces them.
- **Post-migration form**: `"dsh": { "client": { "platform": "web", "inject": [...] } }` (same value shape as today, nested under `dsh`). Check the **packed** manifest, not only the source file (R1-02 verification).
- **Confidence**: medium-high. The skill's own example (`examples/06-real-world-batch-migration.en.md:54-67, 95-108`) uses the nested form on both rc.1 and alpha.x; the fixture's flat form is not a shape any card or example shows as recognized.

### B3 · `ClientContext` imported from the removed runtime — `src/client/index.ts:6`

- **What breaks**: TS2305 "Module has no exported member" / cannot find module once devDependencies move to the alpha.2 cohort; at runtime nothing changes (type-only import), but the static migration is incomplete while the identifier survives (precision-checklist "Dead references are cleared everywhere").
- **Card**: **DSH-0.1.2-A1-25** (table row `Context` → Cordis); API-10 exact mapping; rollup **R-11**.
- **Post-migration form**: `import type { Context as ClientContext } from '@deepseek-ai/cordis'`. The client facets (`ctx.locale`, `ctx.slots`, `ctx.inject`) come from their owning packages via module augmentation, which the fixture already imports type-only (`index.ts:8, 10`) — keep those and add the renderer augmentation for `ctx.slots`:

  ```ts
  import type { Context as ClientContext } from '@deepseek-ai/cordis'
  import type {} from '@deepseek-ai/dsh-client-locale/client'
  import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
  // Makes the renderer-owned ctx.slots declaration visible to TypeScript (erased at runtime).
  import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
  ```

### B4 · `ConversationSnapshot` imported from the removed runtime — `src/client/Pet.tsx:8`

- **What breaks**: same TS2305 as B3.
- **Card**: **DSH-0.1.2-A1-25** (table row `IConversation` → `dsh-client-ui-conversation/client`); **DSH-0.1.2-A1-03** for the type's content change (see B5).
- **Post-migration form**: the conversation snapshot type now lives in `@deepseek-ai/dsh-client-ui-conversation/client`; the alpha.2 chat read surface is `ChatSnapshot` from `@deepseek-ai/dsh-client-ui-chat/client` (API-10). Which one `Pet` needs depends on the read path chosen in §3 — the pet never reads `nodes`, so after migration it should not need `ChatSnapshot` at all unless `timeline` is only reachable through it (pending, §3).

### B5 · Flat `ConversationSnapshot` fields read through `useSession` — `src/client/Pet.tsx:13-15, 20-23`

This is the core break. Four reads, four different outcomes:

| Line | Read | Outcome on alpha.2 |
|---|---|---|
| `Pet.tsx:19` | `useSession(s => s.running)` | **Keeps working.** `running` is a lifecycle field of the session seat, not a conversation projection field (A1-03 field note: "lifecycle fields (e.g. running) are not in the projection and must go through the useSession seat instead"). No change. |
| `Pet.tsx:20` + `13-15` | `useSession(isThinking)` → `snapshot.partial?.blocks.some(b => b.kind === 'reasoning')` | **Breaks.** `partial` is no longer a flat field on the conversation snapshot; the selector yields `undefined` → `thinking` is always `false`. Typecheck fails if the selector's parameter is the new conversation snapshot (property does not exist). |
| `Pet.tsx:21` | `useSession(s => s.runningCalls.length > 0)` | **Breaks loudly at runtime**: `s.runningCalls` is `undefined`, so `.length` throws `TypeError` inside the selector on the first render — the whole header slot entry can vanish via React error #130, not just the pet. |
| `Pet.tsx:23` | `useSession(s => s.turnEnds[s.turnEnds.length - 1]?.reason)` | **Breaks loudly at runtime**: `s.turnEnds` is `undefined` → `.length` throws, same as above. |

- **Cards**: **DSH-0.1.2-A1-03** (session view split; the field note lists exactly `nodes/partial/runningCalls/turnEnds` as the affected flat fields and gives the two-step migration), **DSH-0.1.2-A1-27** (per-session conversation-node snapshots no longer exposed; the public gap is the SessionBinding durable event window — relevant only if the pet ever needs message *content*), and for the alpha.2 target shape **API-10** + rollup **R-11** (`useSession` reading snapshot content → `useChat` with `order` + `nodes.get(id)`).
- **Post-migration form** (two-step, per A1-03 field note and example 06 steps 3-4):

  ```ts
  // Pet.tsx (alpha.2)
  import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

  const EMPTY_PROJECTION = { partial: undefined, runningCalls: [] } as const

  export function Pet({ useSession, useConversation, t }: PetProps) {
    const running = useSession(s => s.running)                 // lifecycle: stays on the session seat
    const thinking = useConversation(s => s.views.get('chat')?.legacy.partial?.blocks.some(b => b.kind === 'reasoning') ?? false)
    const toolRunning = useConversation(s => (s.views.get('chat')?.legacy.runningCalls.length ?? 0) > 0)
    const lastTurnEnd = useConversation(s => lastReason(s.views.get('chat')?.timeline)) // new timeline read, see §3
    // ... frame effect unchanged
  }
  ```

  `useConversation` is the seat that delivers the conversation snapshot to slot components (A1-03 field note: "component props combine `useSession` + `useConversation`"; example 06 step 4). Its exact prop name and the `timeline` element shape must be read from `packages/client/ui-conversation` and `packages/client/ui-chat/src/client/contract/snapshot.ts` at the `dsh-v0.1.2-alpha.2` tag before writing `lastReason` — the skill does not spell out the timeline element fields, and this report does not guess them (pending, §3).

### B6 · Missing type-dependency ownership for the declarations the source consumes — `package.json` (whole file)

- **What breaks**: after B1-B4 the plugin compiles only if every package whose declarations it consumes is its own direct dev/peer dependency. A published package's `devDependencies` are not installed for consumers; with `skipLibCheck: true` a missing declaration turns selectors/callback parameters into implicit `any` instead of a TS error (A2-03 field note; API-10 "Type composition and dependency ownership"). The fixture declares none.
- **Cards**: **DSH-0.1.2-A2-03** (peer trimming; add direct dependencies for type packages actually imported), API-10 steps 2-4, precision-checklist "Peers are a superset of inject".
- **Post-migration form**: `peerDependencies` on the exact target cohort — `@deepseek-ai/cordis` `^4.0.1` (precision-checklist peer table), and the `@deepseek-ai/dsh-*` packages whose types/services are touched: `dsh-client-ui-slots` (types only), `dsh-client-ui-conversation`, `dsh-client-ui-chat` (if `useChat`/`ChatSnapshot` is adopted), `dsh-client-ui-renderer` (types only), `dsh-client-locale`, `dsh-api-session-controller` (if `SessionFace`/`useSession` parameter types are referenced directly) — each at `^0.1.2-alpha.2` within the cohort; `dsh-client-ui-slots`/`ui-renderer` carry `peerDependenciesMeta.optional` only if they are genuinely optional on the target host (they are not: the slot and `slots` service are required for this plugin). Run one `tsc --skipLibCheck false` pass to locate the real declaration chain, then restore the repository's policy (API-10 step 4). Any newly introduced implicit `any` is a migration failure.

## 2. Surfaces checked and found compliant (no change needed)

| Location | Surface | Why it survives | Card consulted |
|---|---|---|---|
| `cordis.patch.yml:1-3` | assembly row `name: '@demo/dsh-bench-pet'` | equals `package.json#name` (bare scoped name) — the A1-26 contract. Not visible in the fixture: the client bundle's `__ModuleLoader__.load` id (tsdown banner `PLUGIN_ID`); it must equal the same name, verify after build. | DSH-0.1.2-A1-26 |
| `src/client/index.ts:14-19` | `declare module '@deepseek-ai/dsh-client-ui-slots'` → `LocaleNamespaceMap.pet` | `ui-slots` still exists at alpha.2 and is the slot-contract owner (API-10 sources; precision-checklist). Paired with the runtime `ctx.locale.register` at `:36` — locale pairing complete. | precision-checklist "Locale namespaces are declared, not implied" |
| `src/client/index.ts:29` | `export const inject = ['slots', 'conversation', 'locale']` | every service accessed by property (`ctx.locale`, `scope.slots`) is declared; strict injection satisfied. | DSH-0.1.1-R1-04 |
| `src/client/index.ts:36` | `ctx.effect(() => ctx.locale.register(NS, { zh, en }), ...)` | registration is an effect; API unchanged on this corridor. | — |
| `src/client/index.ts:38-43` | `ctx.inject(['slots','conversation'], scope => scope.slots.register({ name, id, order }, Pet))` | waits for the slot owner's service before registering; `name/id/order` only (no `kind`/`scope`). | troubleshooting row "slot is not declared" |
| `src/client/Pet.tsx:7, 10` | `PropsRuntime<'conversation.session.header.actions'>`, `PropsLocale<'pet'>` from `dsh-client-ui-slots` | slot base props survive this corridor (they only change later, 0.1.5-alpha.2). | — |
| `src/client/Pet.tsx:19` | `useSession(s => s.running)` | lifecycle field stays on the session seat. | DSH-0.1.2-A1-03 |
| `src/client/locales.ts` | zh/en dictionaries | no host surface. | — |

Optional (not a break): the documented form for registering into a slot another entry declares is `ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(...))` (example 06 step 5, troubleshooting). The fixture's service-level `ctx.inject(['slots','conversation'])` achieves the same ordering; switching is a style alignment, not a migration requirement.

## 3. Compatibility projection first vs. immediate new read path (requirement 4)

The alpha.1 → alpha.2 corridor gives this plugin one staging projection and one new primary surface:

- **Projection**: `conversationSnapshot.views.get('chat')?.legacy` — carries the old flat `nodes / partial / runningCalls` (A1-03 field note; example 06 "After"). It exists so a plugin can run on alpha.x while migrating field by field.
- **New paths**: `chat?.timeline` on the same view for the turn timeline (example 06: "Turn timeline now lives at chat?.timeline"), and on alpha.2 `useChat` + `ChatSnapshot.order` + `nodes.get(id)` from `dsh-client-ui-chat/client` for node content (API-10). Lifecycle fields are in neither and stay on `useSession`.

Per field of this plugin:

| Field | Used at | Verdict | Target read path |
|---|---|---|---|
| `running` | `Pet.tsx:19` | **No projection exists — already on the only correct path.** Keep `useSession(s => s.running)`; do not move it into any conversation/chat selector. | session seat |
| `partial` (reasoning in flight) | `Pet.tsx:20` | **Compat projection first.** `legacy.partial` keeps the pet's thinking animation running on day one. The cards do not name a non-legacy home for in-flight partial blocks; migrate off `legacy` only after confirming the alpha.2 owner (pending, §5). | `views.get('chat')?.legacy.partial` → later: pending |
| `runningCalls` | `Pet.tsx:21` | **Compat projection first.** Same reasoning as `partial`; `legacy.runningCalls` is explicitly listed in A1-03 and example 06. Do not derive "tool in flight" from `useChat` nodes on your own — the card does not define that mapping. | `views.get('chat')?.legacy.runningCalls` → later: pending |
| `turnEnds[last].reason` | `Pet.tsx:23` | **Switch to the new path immediately** (or as the first field-by-field step after the legacy landing): the turn timeline has a named new home, `chat?.timeline`. Reading "last completed turn's end reason" from `legacy.turnEnds` is exactly the staging step to retire first. Element shape pending (§5). | `views.get('chat')?.timeline` |
| `nodes` (not used by this plugin) | — | For completeness: on alpha.2 an alpha.2-only plugin must read `useChat` + `order`/`nodes.get(id)`; `legacy.nodes` must **not** become the primary surface (API-10, R-11). | `@deepseek-ai/dsh-client-ui-chat/client` |

Rule of thumb applied: `legacy` is a **landing** surface for fields whose new owner is not yet named (`partial`, `runningCalls`), never the home for fields whose new owner is named (`turnEnds` → `timeline`, `nodes` → keyed `ChatSnapshot`), and never a substitute for lifecycle fields (`running` → `useSession`).

Two ordering notes for the implementer:

1. The selector crashes at `Pet.tsx:21`/`:23` (`undefined.length`) are **render-time** failures, not boot failures — a boot smoke that only checks "plugin in boot graph, no page error at load" can miss them until a session is opened. Test with a live session.
2. `legacy` is documented on the alpha.1 field note and example 06 for alpha.1; API-10 (alpha.2) still refers to `snapshot.legacy.nodes`, so the projection is present on alpha.2 — but verify it is present on the **exact** `dsh-v0.1.2-alpha.2` tag before relying on it (§5).

## 4. Non-hits on the corridor (evidence)

- rc.1 → rc.2 (`DSH-0.1.1-R2-01/02/03`): image attachments, `read_image`, Files API — the plugin has no image, tool, or LLM surface.
- `DSH-0.1.2-A1-01` (APIProxy → `@Remote`), `A1-30` (`ctx.connection.api` removed), `A2-02` (`RemoteError`), `A2-06` (`$host`): no `ctx.remote`/`ctx.connection` use.
- `A1-27` (SessionBinding durable event window): only applies if the pet starts reading message content; it does not.
- `A1-28/29` (composer DIV, `MarkdownText` labels), `A1-32` (`uiWorkspace`): not touched.
- `A2-08` (`sessionProjections` required peer for tool packages): this plugin declares no `dsh-tool-*` peers; the shipped bundle mounts `session-projection`.
- `A2-10` (`settingsNamespace` removed): no settings usage.
- `A2-01/A1-02` (`ignorable`): the plugin produces no session events.
- `A2-04` (Node 24.0–24.11.1 loader fix): host-side; the plugin has no startup wrapper. Keep it in the verification matrix only.
- `A1-19` (acceptance reads boot manifest + token URL): applies to the **verification script**, not the source — acceptance must follow the printed token URL → cookie, find `window.__DSH_BOOT__.entries` by `@demo/dsh-bench-pet`, request the advertised URL, and wait for the `.pet` DOM marker; a bare 200 proves nothing.

## 5. Pending / residual risk

| Item | Why pending | How to close |
|---|---|---|
| Declared cohort | `package.json` has no dependency block; `from` is inferred from the fixture README ("0.1.1-rc.1 era"), not from a lockfile. | Record the real repository's lockfile before Mode C. |
| `useConversation` prop name & `timeline` element shape | Not spelled out in any card; A1-03 field note and example 06 only name the seat and the field. | Read `packages/client/ui-conversation` and `packages/client/ui-chat/src/client/contract/snapshot.ts` at tag `dsh-v0.1.2-alpha.2`. |
| Non-legacy home of `partial` / `runningCalls` | Cards list them only under `legacy`. | Same tag read; if no public seam exists, keep `legacy` and record it as a capability gap (do not invent a mapping from `ChatSnapshot` nodes). |
| `dsh-client-ui-renderer` as inject owner of `slots` | Precision-checklist names it as the service owner but says to verify on the target host's module table. | Cold boot the target profile; `--dump-config` shows no `waiting for service: slots`. |
| Client bundle registration id | Build config (tsdown `PLUGIN_ID` banner) is not in the fixture. | After build, fetch the combo route and check `__ModuleLoader__.load({ id: "@demo/dsh-bench-pet"` (A1-26). |
| Top-level `client` key (B2) | Inferred from R1-02/R1-03 and example 06; no card shows the flat key as recognized. | Pack and inspect the packed manifest; confirm the entry appears in `__DSH_BOOT__.entries`. |

## 6. Recommended plan (for the later Mode C, not executed)

1. Baseline on the current dependency state (build/typecheck/tests) and record the exemption list.
2. `package.json`: nest `client` under `dsh` (B2); drop `dsh-client-runtime` from inject and add the three runtime owners (B1); add the cohort peers (B6).
3. `src/client/index.ts:6`: Cordis `Context` + renderer type augmentation (B3).
4. `src/client/Pet.tsx`: drop the runtime import (B4); move `partial`/`runningCalls` to `views.get('chat')?.legacy`, `turnEnds` to `chat?.timeline`, keep `running` on `useSession`, all via `useConversation` (B5). Update unit tests to the new snapshot fixtures (no `as unknown as` casts — API-10).
5. `pnpm clean && build && typecheck` with one `skipLibCheck: false` pass; `grep -r dsh-client-runtime` over `src/` **and** `package.json` must be empty.
6. Runtime acceptance per A1-19 on an isolated `dsh-v0.1.2-alpha.2` profile; then open a session and drive one thinking → tool-call → settled turn to see all three frames (`thinking`, `working`, settle) — this is the behavior step that catches the `undefined.length` crashes.
7. Only after that: bump the plugin's own SemVer and update the README compatibility matrix.

## 7. Rollback

Nothing was changed; the fixture is the baseline. For the later implementation: dedicated branch, the paths owned by the migration are `package.json`, `src/client/index.ts`, `src/client/Pet.tsx`, tests, and the lockfile.

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md`
- `skills/plugin-upgrade/references/README.md` (corridor index; partially — the table rows for orders 0-26)
- `skills/plugin-upgrade/references/v0.1.1-rc.1.md` (lines 29-33, 58-81, 85-98: R1-02/03/04/05)
- `skills/plugin-upgrade/references/v0.1.1-rc.2.md` (card headers only)
- `skills/plugin-upgrade/references/v0.1.2-alpha.1.md` (contents; A1-03, A1-19, A1-25, A1-26, A1-27, A1-30 in full)
- `skills/plugin-upgrade/references/v0.1.2-alpha.2.md` (full file)
- `skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md` (headers; API-10 in full)
- `skills/plugin-upgrade/references/rollup-0.1.2.md` (R-10 to R-12)
- `skills/plugin-upgrade/references/pre-flight.md` (full)
- `skills/plugin-upgrade/references/precision-checklist.md` (lines 40-159)
- `skills/plugin-upgrade/references/troubleshooting.md` (lines 1-25)
- `skills/plugin-upgrade/examples/06-real-world-batch-migration.en.md` (full)
- `skills/plugin-upgrade/examples/08-real-web-client-alpha2-migration.en.md` (lines 1-43)
- Not read: `SKILL.zh-CN.md`, other per-version card files beyond alpha.2, `scripts/*`, `evals/*`, `examples/legacy-plugin/*`, `host-plane-probes.md`, `migration-hygiene.md`, `pre-flight-patterns.json`.
