# Input recall after dsh 0.1.6-alpha.1 → 0.1.6-alpha.2

## Why the chord stays live but recall stops

In `plugin/src-client-index.ts`, activation checks `sessions.list`, `sessions.scope`, `sessions.sessionOf` and `uiConversation.binding`. All are present. The guard therefore calls `applyBody` and has no reason to render its remediation banner. The effect registers a capturing `keydown` listener on **window**. The handler filters for Ctrl+ArrowUp/Down in a composer, without Alt, Meta or active IME composition, then calls `resolve()`.

The first read in `resolve()` is `sessions.list.getSnapshot().current`. The snapshot object exists. Reading its missing property produces JavaScript `undefined`, exactly the value the old plugin used to mean “no session selected.” The explicit `id === undefined` branch returns `null`; the handler sees `null` and returns before session scope, history extraction, draft access, event cancellation or draft mutation. This path contains no throw or log. Native cursor movement and a clean console are both expected.

This explains how a working listener can receive the chord and bail. The 57-entry combo includes this client entry with no pending or duplicate loader IDs. Re-linking, refreshing and disabling other plugins did not change the symptom, and the chord still had no other handler after removing the junction. A slot re-registration or an inject-only edit cannot repair the obsolete read. Static evidence establishes the early return **if the handler is entered**; it does not directly observe delivery, focus/IME filtering, or prove which artifact bytes the browser executed. A breakpoint at handler entry and another at the id check would distinguish these. The update chip reports plugin release status, which says nothing about its compatibility with this host.

## What the snapshots establish

| Fixture declaration | Contract used by recall |
|---|---|
| `host-types/session-list-alpha1.d.ts` | `ISessions.list` yields `SessionListState` with `byId` and required property `current: SessionId \| undefined`. The main view supplies the meaning of that ID. |
| `host-types/session-list-alpha2.d.ts` | The list yields `SessionListSnapshot` with `items`, `state`, `phase`, `error`, `subagentsByParent` and `jobsBySession`. It is a catalog shared across session instances. It omits `current` even with a live main session. The former property read consequently produces `undefined` on every qualifying press. `scope(id)` still exists. |
| `host-types/ui-session-service-alpha2.d.ts` | `UiSession` from `@deepseek-ai/dsh-client-ui-session` is exposed as `uiSession`. Its public `adapter.current` is an `ObservableSnapshot<SessionBindingValue>`. A live `getSnapshot()` has `key` (session ID), `ctx` (the bound instance’s session-scoped context), `hooks`, `keyedHooks` and `props`. The documented absent binding has `key === undefined`. |

## One build for both hosts

Keep the existing required injections for `sessions`, `uiConversation` and `conversation`. Declare `uiSession` as optional where the plugin’s Cordis declaration format supports optional injection, and access it weakly with `ctx.get('uiSession')`. With the existing required-only array form, keep those three entries and use the weak lookup for the optional service. Adding a fourth unconditional requirement would prevent the fallback from activating on a profile without that provider. Use the package’s declaration augmentation as a type-only import if required at build time. The version card reports the adapter on both stock tags; the sealed alpha.1 excerpt only guarantees the legacy path. Select by capability and read the current binding anew on each press.

Replace the closure inside `applyBody` with the following. The legacy projection is local so compilation against the alpha.2 declarations does not imply a catalog-wide guarantee that `current` exists.

```ts
const resolve = (): ResolvedSession | null => {
  const source = ctx.get('uiSession')?.adapter?.current
  type SessionId = Parameters<ISessions['scope']>[0]
  let id: SessionId | undefined
  let actx: ClientContext | undefined

  if (typeof source?.getSnapshot === 'function') {
    const binding = source.getSnapshot()
    if (binding?.key === undefined) return null
    id = binding.key
    actx = binding.ctx
  } else {
    const snapshot = sessions.list.getSnapshot()
    const legacy = snapshot as typeof snapshot & { readonly current?: SessionId }
    id = legacy.current
    if (id === undefined) return null
    actx = sessions.scope(id)
  }
  if (id !== lastSessionId) {
    browse = IDLE
    lastSessionId = id
  }
  if (actx === undefined) return null
  const conversation = actx.get('conversation') as IConversation | undefined
  if (conversation === undefined) return null
  const chat = ctx.uiConversation.binding(id).snapshot.getSnapshot().views.get('chat')
  const nodes = chat === undefined ? EMPTY_NODES : chat.legacy.nodes
  return { input: conversation.input.for(actx), nodes }
}
```

With the adapter available, its absent binding is authoritative. With only alpha.1 services available, the legacy ID leads to `sessions.scope(id)`. Both branches resolve `conversation` from the selected instance and pass that same context to `conversation.input.for(actx)`. The ID independently selects the matching chat view.

## Harden the activation guard

At client activation, after dependency injection and before accepting the guard or installing the capture listener, call the actual snapshot getter and validate the consumed contract. For the legacy branch test property membership (`'current' in snapshot`), which distinguishes an idle alpha.1 session from the removed alpha.2 property. For the adapter, verify a callable getter and the binding shape, allowing an explicitly absent key. With a selected session require a usable key, a scoped context with callable `get`, and a scoped conversation with callable `input.for`. Catch probe failures at the guard boundary and show one diagnostic identifying the broken path. Emptiness of history is legitimate.

When activation happens before selection or service readiness, perform the structural check immediately and finish the live probe on the first ready, bound main session (subscribe to the source and dispose the subscription with the effect). Distinguish that waiting state from incompatibility. A live-session canary at activation would have exposed the old resolver returning null with an open conversation. A guard that merely tests whether service members exist never observes their returned payloads.

## Verification and host prevention

Use the same client bundle with two minimal host doubles or isolated already-available profiles. On alpha.1 provide a selected legacy ID, no adapter and a different scoped draft per ID. On alpha.2 omit catalog `current`, provide the bound `key` and `ctx`, and make a call to `sessions.scope` fail the test. Start each run with a focused composer, two distinct sent messages and a draft. Ctrl+Up should recall the latest and then the previous message; Ctrl+Down should walk forward and restore the draft. Assert the scoped facade receives the expected text and that handled events are canceled. Switch sessions and confirm the first recall uses only the new history. Start once with no selection and then open a session to check deferred validation. Feed the old resolver an alpha.2 catalog as a negative control; the hardened guard must diagnose the unsupported path before silently accepting key presses. A browser run should also observe the two breakpoints described above.

One host-side option is to **version the injected sessions contract at the service boundary** when its snapshot shape changes. Expose the breaking provider under a new identity and have the activation dependency check report the unsatisfied legacy `sessions` requirement for old plugins. That moves detection to activation even for already-built JavaScript. Simply removing a TypeScript field only catches a rebuild; a throwing compatibility getter for `current` first fires when this plugin reads it, on a keystroke.

## Evidence and scope

Applied the supplied plugin-upgrade skill in read-only inspection mode, using card DSH-0.1.6-A2-01 and the supplied declarations for the exact shapes. The card’s alternative catalog lookup mentions `byId`; the sealed alpha.2 declaration exposes `items`, so this recipe uses the public main-view adapter. The report is the only change. The pack contains excerpts rather than a buildable plugin and two host installations. No baseline build, host migration, installation or real-browser verification was performed; there are no fixture changes to roll back.

Local check performed: executed the resolver from this report with its TypeScript annotations stripped, using in-memory doubles for both hosts. Both branches returned the expected scoped input and empty node array for two successive session IDs, then returned null with no selection. The alpha.2 double rejected any legacy scope lookup. This checks resolution only; keyboard delivery, history traversal and real-host activation remain proposed tests.
