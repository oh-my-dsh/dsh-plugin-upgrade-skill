# S23 · The Compat Guard That Passed — read-only diagnosis (Mode A · inspect)

Host corridor: `dsh-v0.1.6-alpha.1 → dsh-v0.1.6-alpha.2` (npm global, Windows, web profile). Skill card hit: **DSH-0.1.6-A2-01** (`references/v0.1.6-alpha.2.md`), cross-checked against the sealed fixture types. No files under `fixture/` or `skills/` were modified; nothing was installed or executed against a host.

---

## 1. Silent-failure attribution

### Per-keystroke resolution path (`plugin/src-client-index.ts`)

`window` capture `keydown` → `onKeyDown` (L50) → chord filter passes (Ctrl+Arrow, composer target) → `resolve()` (L33–48):

| step | line | read |
|---|---|---|
| 1 | L34 | `sessions.list.getSnapshot().current` |
| 2 | L35 | `if (id === undefined) return null` |
| 3 | L41 | `sessions.scope(id)` |
| 4 | L43 | `actx.get('conversation')` |
| 5 | L45–46 | `ctx.uiConversation.binding(id).snapshot…views.get('chat').legacy.nodes` |
| 6 | L47 | `conversation.input.for(actx)` |

Then L55–56: `if (resolved === null) return` — **before** `preventDefault`, before any state change.

### The exact read that now fails

**L34: `sessions.list.getSnapshot().current`.** On alpha.1 the list snapshot is `SessionListState { byId; current: SessionId | undefined }`. On alpha.2 it is `SessionListSnapshot { items; state; phase; error; subagentsByParent; jobsBySession }` — **no `current` member**. In JavaScript reading an absent property yields `undefined`, so L35 fires on every keystroke and `resolve()` returns `null` on **every** press, regardless of which session is open. Steps 3–6 are never reached, so `scope(id)`, the session-scoped `conversation` service, `uiConversation.binding(id)` and `input.for(actx)` are all innocent here (they never execute).

### Why nothing surfaces anywhere

- **Why the guard passes**: `applyWithCompat` (L79–90) probes four *members on the service objects*: `sessions.list`, `sessions.scope`, `sessions.sessionOf`, `uiConversation.binding`. All four still exist on alpha.2 (`list` is still an `ObservableSnapshot`, `scope(id)` is still on `ISessions` per the alpha.2 excerpt's NOTE). The guard checks that the *service* has the member, not that the *value the member yields* has the field the code reads. The break is one level deeper than the probe.
- **Why no console error**: nothing throws. The only removed thing is a property on a plain snapshot object; property access on a missing key is `undefined`, not a `TypeError`. `resolve()` then takes its own explicit `return null` branch, which `onKeyDown` treats as "no session open — ignore". The plugin's own defensive null-handling, written for the legitimate "no session yet" case on alpha.1, is what converts a contract break into a silent no-op. There is no `console.*` call on that path, and the host never sees a failed read.
- **Why the chord is not swallowed**: `preventDefault()`/`stopPropagation()` are only called after a non-null resolve (L61–62), so the browser's native caret movement continues — exactly the reported symptom.
- **Why the other five plugins work**: they do not read `SessionListState.current`. Slot components (scope `session`) receive their session context through their Provider and are unaffected; a panel that opens on demand resolves its session from its own slot scope.

### What this settles and does not address from the already-tried list

| tried item | settled? |
|---|---|
| 1. Clean F12 console | **Explained** — no exception is possible on this path; a clean console is the expected signature of a field-level removal behind explicit null-guards. |
| 2. No compat banner | **Explained** — the guard's probes are all satisfied; the guard is blind to this break class (section 4). |
| 3. Re-linked junction / hard refresh | **Settled as irrelevant** — the boot log shows `@dsh-external/dsh-input-history/client.js` in the 57-entry combo with no pending entries; the plugin loads and activates. |
| 4. Disabled every other plugin | **Settled as irrelevant** — the failure is a host-contract read, not plugin interaction. |
| 5. Update chip "latest" | **Settled as irrelevant** — the plugin's own SemVer says nothing about the DSH host corridor it was built against; "latest" means the latest build that still targets alpha.1 declarations. |
| 6. Chord not taken by anything else | **Settled as irrelevant** — consistent with the handler firing and bailing at L35. |
| Colleague: "re-register slot / add `uiSession` to `inject`" | **Partly right, partly wrong.** Right: the alpha.2 multi-instance Session refactor is the cause. Wrong: there is no slot registration in this plugin to re-register, and merely adding `'uiSession'` to `inject` changes nothing while L34 still reads `.current`. The fix is the *read*, not the declaration alone (section 3). |

**Not addressed by this reading:** whether steps 4–6 still yield usable values on alpha.2 once L34 is fixed. Specifically (a) `sessions.scope(id)` semantics under multi-instance retention — the excerpt confirms the member exists but not what it returns for a session not retained by the main view; (b) whether `uiConversation.binding(id).snapshot.getSnapshot().views.get('chat')?.legacy.nodes` still carries the prior user turns on alpha.2 (the `legacy` naming is a known hazard — the skill's 0.1.2-alpha.2 API-10 ledger records keyed chat snapshots being retired earlier in the corridor). Both must be verified after the migration (section 5) rather than assumed.

---

## 2. Evidence mapping

### What changed about the snapshot the plugin reads

| | alpha.1 `SessionListState` | alpha.2 `SessionListSnapshot` |
|---|---|---|
| members | `byId: Record<SessionId, SessionSummary>`, **`current: SessionId \| undefined`** | `items: readonly SessionListEntry[]`, `state: 'idle' \| 'loading' \| 'error'`, `phase`, `error: RemoteFailure \| null`, `subagentsByParent`, `jobsBySession` |
| "current session" expressed as | a first-class field on the list snapshot | **not on the list at all** — per the excerpt's JSDoc "navigation belongs to view owners"; the main view's selection is owned by `uiSession.adapter.current` |
| `sessions.scope(id)` | present | present (excerpt NOTE) — but not the id source anymore |

The design move behind it: on alpha.2 Session ownership is per-source reference counting, so "current" is no longer a global fact the controller can publish on one list; it is *which binding the main view currently holds*. That fact moved to a service whose job is bindings.

**What the plugin now receives on every keystroke:** `sessions.list.getSnapshot().current` → `undefined` → `resolve()` → `null` → `onKeyDown` returns without side effects. Deterministically, on every press, on every session.

### The canonical replacement read (`host-types/ui-session-service-alpha2.d.ts`)

- **Service**: `UiSession`, exported by the `@deepseek-ai/dsh-client-ui-session` client bundle; **inject name `'uiSession'`**. Per the skill card it is *not new* — `@deepseek-ai/dsh-client-ui-session` registers it on alpha.1 too (alpha.1 `ui-approval` already injects it); alpha.2 adds the public `adapter`.
- **Observable**: `ctx.uiSession.adapter.current: ObservableSnapshot<SessionBindingValue>` — "binding source of the main view's current session". Subscribe with `.subscribe(listener)`; read with `.getSnapshot()`.
- **Value shape**: `SessionBindingValue { key: SessionId; ctx: Context; hooks; keyedHooks; props }`.
  - `key` — the bound session's id; **`undefined` when no main session is retained** (the service publishes the absent value, it does not throw).
  - **`ctx` — the session-scoped context: "services registered under this session resolve here".** This is the field that replaces `sessions.scope(id)` for session-scoped service resolution: `binding.ctx.get('conversation')` instead of `sessions.scope(id).get('conversation')`.
- The service also exposes `sourceFor(owner: SessionBinding | SessionId): BindingSource` for a *specific* session and `provide(descriptor)` for contributing session-scoped standard sources — not needed for this plugin.

Note on the card vs. the sealed excerpt: the skill card also offers deriving the main session from `sessions.list.getSnapshot().byId` as the row with `retainedBy.mainView > 0`. The sealed alpha.2 excerpt exposes `items`, not `byId`. Both agree on the primary path (`uiSession.adapter.current`); the catalog-derived alternative depends on an alpha.2 detail the excerpt does not show, so this report does **not** build on it.

---

## 3. Migration recipe

### `inject` declaration

Add `'uiSession'`. Keep `'sessions'` (still used as the alpha.1 fallback and the alpha.2 `scope` fallback), `'uiConversation'` (unchanged) and `'conversation'`:

```ts
export const inject = ['sessions', 'uiSession', 'uiConversation', 'conversation']
```

`uiSession` resolves on both tags, so a strict-injection build never goes pending on either host. Removing `'sessions'` would break alpha.1, where it is the only id source.

### How the session-scoped context reaches the conversation service

On alpha.2: `uiSession.adapter.current.getSnapshot()` → `SessionBindingValue.ctx` → `binding.ctx.get('conversation')` → `IConversation`. The scoped context is *handed to the plugin by the binding value*; the plugin no longer asks the controller to look one up by id. On alpha.1 (no `adapter`, no `ctx` on a binding): `sessions.list.getSnapshot().current` → `sessions.scope(id)` → `actx.get('conversation')`. The recipe below tries the alpha.2 path first and falls back per step, so one build serves both hosts and nothing throws where a member is absent.

### Corrected resolution (dual-host, one build)

```ts
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  ConversationNode, IConversation, SessionInput,
} from '@deepseek-ai/dsh-client-ui-conversation/client'

/** Main-view session as published by uiSession on alpha.2 (absent on alpha.1). */
interface SessionBindingLike { readonly key: string | undefined; readonly ctx?: ClientContext }
interface UiSessionLike { adapter?: { current: { getSnapshot(): SessionBindingLike } } }

/** Legacy alpha.1 list snapshot; `current` is absent on alpha.2. */
interface LegacyListLike { readonly current?: string | undefined }

/** A session-scoped context plus its id, however the host in hand exposes them. */
interface ScopedSession { readonly id: string; readonly actx: ClientContext }

const EMPTY_NODES: readonly ConversationNode[] = []

/**
 * Resolve the main-view session's scoped context on both alpha.1 and alpha.2.
 * alpha.2: uiSession.adapter.current carries the scoped ctx directly.
 * alpha.1: sessions.list.current + sessions.scope(id).
 * Returns null when no main session is retained or neither path yields a scope.
 */
function resolveScope(ctx: ClientContext, sessions: ISessions): ScopedSession | null {
  const uiSession = (ctx as unknown as { uiSession?: UiSessionLike }).uiSession
  const binding = uiSession?.adapter?.current.getSnapshot()
  if (binding !== undefined && binding.key !== undefined) {
    if (binding.ctx !== undefined) return { id: binding.key, actx: binding.ctx }
    // alpha.2 host without the ctx field on the binding: fall through to scope().
    const scoped = sessions.scope(binding.key)
    if (scoped !== undefined) return { id: binding.key, actx: scoped }
    return null
  }
  const legacyId = (sessions.list.getSnapshot() as LegacyListLike).current
  if (legacyId === undefined) return null
  const scoped = sessions.scope(legacyId)
  return scoped === undefined ? null : { id: legacyId, actx: scoped }
}

function applyBody(ctx: ClientContext): void {
  let browse: HistoryBrowse = IDLE
  let lastSessionId: string | undefined
  const sessions: ISessions = ctx.sessions

  const resolve = (): ResolvedSession | null => {
    const scoped = resolveScope(ctx, sessions)
    if (scoped === null) return null
    const { id, actx } = scoped
    if (id !== lastSessionId) {
      // Session switch: recall must start fresh on the new session.
      browse = IDLE
      lastSessionId = id
    }
    const conversation = actx.get('conversation') as IConversation | undefined
    if (conversation === undefined) return null
    const chat = ctx.uiConversation.binding(id).snapshot.getSnapshot().views.get('chat')
    const nodes = chat === undefined ? EMPTY_NODES : chat.legacy.nodes
    return { input: conversation.input.for(actx), nodes }
  }

  // onKeyDown unchanged (L50–65).
}
```

Design points:

- **Feature-detect the value, not the service.** The branch is on `binding?.key !== undefined`, i.e. on what the host actually publishes, so it is correct on a host where `uiSession` exists but has no `adapter` (alpha.1).
- **No `?.` chain on `sessions.list.getSnapshot().current` as the *only* fix.** `snapshot.current?.` would stop a hypothetical throw but still yield `undefined` on alpha.2; the id has to come from somewhere.
- **Build target.** Compile against **alpha.2** declarations so `SessionListSnapshot` is the source of truth; the alpha.1-only `current` read is confined to the `LegacyListLike` cast. Build once; the alpha.1 path is dead code on alpha.2 and vice versa.
- **Do not** use `retainedBy.mainView`/`byId` in this build: not in the sealed alpha.2 excerpt; if a later host drops `uiSession.adapter` the catalog route can be re-evaluated against that host's declarations.
- **`conversation.input.for(actx)`** is unchanged: `actx` is the same session-scoped `Context`, now obtained from the binding instead of `scope()`.

Pending review (per skill rule "mark pending instead of changing from memory"): confirm on an alpha.2 host that `chat.legacy.nodes` still yields prior user turns and that `uiConversation.binding(id)` accepts a plain `SessionId` on alpha.2. The sealed pack does not cover either.

---

## 4. Guard hardening

### The class of breakage presence-checks cannot catch

**Field-level removal / reshaping behind a stable service identity.** The guard's four probes answer *"does the service object have this member?"* A corridor edge that keeps `sessions`, `sessions.list`, `sessions.scope` and `uiConversation.binding` in place but changes **what those members return** — drops a snapshot field, renames a nested key, changes a callback signature, makes a retained-for-you value optional — passes every probe. The same class includes: an event name that still exists but whose payload lost a field; a selector that now returns `any`; a slot whose props roster changed (the card's sibling DSH-0.1.6-A2-02, where `useSessionPendingInteraction` vanished from `GlobalStandardProps`). The common shape is *contract drift under a stable name*, and the alpha.1 card records the same trap for `agent/session-start`: a listener on a name that no longer fires produces no error and no warning.

Presence checks are also run at the wrong time for this plugin even when they pass: they run once at `apply()`, before any session is retained, so even a correct value-probe would see the *absent* binding and must not treat that as failure.

### What to probe instead

Probe **the value the code actually consumes, end to end**, and probe it **when a session is live**:

1. **Contract probes at activation (cheap, synchronous).** Assert the snapshot *shapes* the code depends on, not the member list:
   - `uiSession?.adapter?.current` exists **or** `'current' in sessions.list.getSnapshot()` — at least one id source must be present; if neither, render the banner. This alone would have caught alpha.2 before the first keystroke.
   - `typeof actx.get('conversation')?.input?.for === 'function'` once a scope is available.
2. **Live dry-run when the main session first binds.** Subscribe to `uiSession.adapter.current` (and, on the legacy path, to `sessions.list`). The first time a binding with a defined `key` arrives, run `resolveScope → actx.get('conversation') → input.for(actx) → uiConversation.binding(key).snapshot.getSnapshot()` inside a `try/catch`. Any `undefined` at a step the plugin requires, or any throw, renders the remediation banner **once** and logs a `console.error` naming the step. The reason this must wait for a binding: at `apply()` time `adapter.current.getSnapshot().key` is legitimately `undefined` ("the service publishes the absent value while no main session is retained"), so activation-time presence of a *value* cannot be required.
3. **Keep the service-presence list** as a fast path for the coarse case (service renamed/removed → strict-injection makes the plugin pending anyway), but treat it as necessary, never sufficient.

Lifecycle summary: presence probes → at `apply()`; shape probes → at `apply()`; value dry-run → on first live binding (subscription), with the subscription disposed through `ctx.effect`.

---

## 5. Verification and prevention

### Verifying the fix on both hosts without a full migration

This is a single read-path change with no dependency, manifest, or slot changes, so the skill's lighter validation layers apply:

1. **Static (both declaration sets).** Typecheck the plugin twice: once against the alpha.2 declarations (the build target — must pass), once against a copy of the alpha.1 declarations (the legacy path — must pass; `LegacyListLike` keeps the `current` read legal on both). No `any` may appear in the `resolveScope` return type.
2. **Runtime, alpha.2 (the broken host).** Cold-start the real profile, confirm the combo row and no pending entries (already shown in the boot log), then behaviour: open a session, send two messages, Ctrl+Up twice must fill the composer with the previous turns, Ctrl+Down must walk back; switch session and confirm recall restarts fresh (the `lastSessionId` reset). Then open **no** session / close the main view and confirm the chords are inert with no console output (the absent-binding path).
3. **Runtime, alpha.1 (the regression host).** Either a second junction against a profile still on alpha.1 or — without a migration — a unit harness that feeds `applyBody` a fake `ctx` with (a) `uiSession.adapter.current` yielding `{ key, ctx }` (alpha.2 shape) and (b) only `sessions.list.current` + `scope()` (alpha.1 shape), dispatching a synthetic Ctrl+ArrowUp and asserting `setDraft` is called. This proves both branches from one build without touching either host.
4. **Guard verification.** On alpha.2 temporarily stub `uiSession` to `undefined` and remove `current` from the fake list snapshot: the shape probe must render the banner. With a binding whose `ctx.get('conversation')` returns `undefined`: the live dry-run must render the banner and log the failing step.
5. **Skill layer checklist**: dependency resolution — unchanged (no cohort change); enablement — the junction row is already in the combo; static — item 1; runtime — items 2–3; behaviour — item 2; wrapper — not applicable (no subprocess).

### The single host-side change that would have made this loud at activation

**Rotate the service identity when its value contract breaks.** The `ISessions` service kept its inject name `sessions` while `list`'s snapshot lost `current`; strict injection therefore resolved the plugin happily. If the breaking corridor had shipped the reshaped controller under a new inject name (e.g. `sessions` → `sessionsV2`, with the old name either gone or provided only by a compatibility package), the plugin's `inject = ['sessions', …]` would have left it **pending (waiting for services: sessions)** — a loud boot diagnostic the alpha.1 cards already record — instead of activating into a silent no-op. Rule for the host: *a removed or retyped member of a published service value is a service-identity change, not a patch.*

Complement in the types (compile-time, catches it on the next plugin rebuild but not for already-built bundles): declare the removed member as `readonly current?: never` on `SessionListSnapshot` with a `@deprecated` JSDoc pointing at `uiSession.adapter.current`, so any rebuild against alpha.2 declarations fails typecheck at the read site instead of relying on `undefined`.

---

## Skill report structure

- **pre-existing**: not collected (Mode A read-only diagnosis; no mechanical suite run).
- **Completed**: attribution to `sessions.list.getSnapshot().current` (DSH-0.1.6-A2-01); evidence mapping to `uiSession.adapter.current` / `SessionBindingValue.{key,ctx}`; dual-host `resolveScope` recipe; hardened guard design; verification plan; host-side prevention.
- **Skipped**: dependency/lockfile/manifest layers (no change proposed); slot re-registration (the plugin registers no slot); `retainedBy.mainView` catalog path (not in sealed excerpt).
- **Pending/residual risk**: alpha.2 behaviour of `chat.legacy.nodes`, `uiConversation.binding(id)` with a bare id, and `sessions.scope(id)` under multi-instance retention — all downstream of the fixed read and unverifiable from the pack.
- **Rollback**: nothing changed; the report only. For the eventual source change, baseline is the plugin's current build; rollback is reverting the single `resolve`/`inject` edit.
- **Recommendations**: ship the shape probe + live dry-run guard as a shared helper for the other five external plugins; adopt the "rotate identity on value-contract break" rule host-side.

---

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/v0.1.6-alpha.2.md` (DSH-0.1.6-A2-01 and A2-02 sections via grep hits, lines 26–55)
- `skills/plugin-upgrade/references/v0.1.6-alpha.1.md` (grep hits only: strict-injection `pending (waiting for services)` diagnostic, `agent/session-start` silent-listener precedent)
- `skills/plugin-upgrade/references/troubleshooting.md` (grep hits only)
- `skills/plugin-upgrade/references/README.md`, `references/jump-0.2.1-alpha.5-to-0.2.2-alpha.2.md`, `references/v0.2.2-alpha.2.md`, `SKILL.zh-CN.md` (grep hits for `uiSession` only — corridor-index confirmation; not read in full)

Not read: `scripts/*`, `examples/*`, other corridor cards.
