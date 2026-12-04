# Input recall on dsh 0.1.6-alpha.2

## Why the keystroke falls through

The boot log includes the input-history client entry and shows no pending entries or duplicate loader IDs. In `plugin/src-client-index.ts`, activation checks `sessions.list`, `sessions.scope`, `sessions.sessionOf`, and `uiConversation.binding`. All four members are available. None of these checks calls `getSnapshot()` or inspects its result. The guard therefore permits `applyBody` to install the capture listener without displaying the remediation banner.

On a Ctrl+ArrowUp/ArrowDown in the composer that passes the modifier and IME filters, the handler calls `resolve()`. The exact broken read is `sessions.list.getSnapshot().current`. The snapshot exists, so JavaScript returns `undefined` for its missing property. The next line explicitly returns `null` for that value. The caller returns before scoping a session, reading chat nodes, computing a history step, calling `preventDefault()` or `stopPropagation()`, or setting the draft. Neither return logs or throws. The browser can still perform normal cursor movement.

This identifies the “listener fires and bails out” path and explains both the clean console and the passing guard. The entry and early return explain why re-linking or disabling other plugins would leave the behavior intact. There is no slot registration in this path. Adding an injection alone would leave the stale read in place. Static evidence does not independently establish delivery of a particular browser event or rule out a separate shortcut conflict. The maintainer tested competing handlers separately. The update chip concerns the installed plugin version and establishes nothing about host compatibility.

## Where the active session went

In `session-list-alpha1.d.ts`, `list` published `SessionListState` with `byId` and an explicit `current: SessionId | undefined` for the main view. In `session-list-alpha2.d.ts`, it publishes a catalog with `items`, `state`, `phase`, `error`, `subagentsByParent` and `jobsBySession`. Selection belongs to a view owner. Reading the old field yields `undefined` on every qualifying press, even with an active conversation. Picking the first catalog item would risk editing another session.

The alpha.2 excerpt `ui-session-service-alpha2.d.ts` identifies the root service `UiSession` (injection name `uiSession`). Its `adapter.current` is an `ObservableSnapshot<SessionBindingValue>`. The main-view binding supplies `key` (session ID), `ctx` (already scoped to that binding), `hooks`, `keyedHooks` and `props`. The excerpt documents an absent binding whose key is undefined despite the narrower declaration. Check the key before using its context.

## One client build for both versions

Keep the existing required dependencies `sessions`, `uiConversation` and `conversation`. Declare `uiSession` as an **optional** injection using the plugin's Cordis dependency-declaration form. Making it a fourth required string would prevent activation on alpha.1. Use a type-only import or a local structural type so the bundle has no runtime import of the alpha.2-only package. The following replaces the resolver inside `applyBody`, using its existing state and constants.

```ts
type Id = Parameters<ISessions['scope']>[0]
type MainSelection = {
  readonly key: Id | undefined
  readonly ctx: ClientContext
}
type BothHostContext = ClientContext & {
  readonly uiSession?: {
    readonly adapter: { readonly current: { getSnapshot(): MainSelection } }
  }
}

const resolve = (): ResolvedSession | null => {
  const uiSession = (ctx as BothHostContext).uiSession
  let id: Id
  let actx: ClientContext | undefined
  if (uiSession !== undefined) {
    const binding = uiSession.adapter.current.getSnapshot()
    if (binding.key === undefined) return null
    id = binding.key
    actx = binding.ctx
  } else {
    const snapshot = sessions.list.getSnapshot() as { readonly current?: Id }
    if (snapshot.current === undefined) return null
    id = snapshot.current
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
  return {
    input: conversation.input.for(actx),
    nodes: chat === undefined ? EMPTY_NODES : chat.legacy.nodes,
  }
}
```

The key and context on alpha.2 come from the same snapshot. An absent modern selection ends the press there. On alpha.1 the ID selects the scope through `sessions.scope(id)`. Both paths resolve the conversation inside that scope and pass the same context to its input facade.

## Guard and host-side prevention

Probe the selected contract while activating the client, after dependency resolution and before installing the keyboard listener. On the modern path, check that the selection observable has a callable getter and inspect the snapshot it returns. Require a binding-shaped object with a key field and, when bound, a context with a callable `get`. On the legacy path require a callable snapshot getter and scoper and check `'current' in snapshot` on the returned object. An explicit undefined selection is a valid idle state. A missing selector field on the catalog is a contract mismatch. Report a structural mismatch once through the activation banner and skip listener installation. If the view has no active binding yet, defer the bound-context probe to the first retained selection and verify scoped conversation/input access when the services are ready. Presence checks alone cannot detect a change to a member's return shape or meaning.

One host-side alternative that would have exposed this change to the **shipped** guard is renaming the incompatible `sessions.list` member to `sessions.catalog` and removing the old member in alpha.2. Its activation check would then fail immediately and display the existing banner. Merely changing a TypeScript declaration does not affect an already-built JavaScript plugin.

## Verification without migrating a profile

Run the same built client against two local service doubles or isolated host profiles. Seed two sessions with distinct sent messages and a composer draft. For alpha.1 supply an explicit legacy current ID, omit uiSession, and check that scope receives that ID. For alpha.2 supply a selected binding and a fieldless-for-selection catalog, and assert that the input comes from the binding context without invoking the legacy scoper. Press Ctrl+Up and Ctrl+Down in the composer, check text and draft restoration, then switch sessions and check that recall starts fresh and edits only the newly selected session. With no selection, check that the event passes through and no warning appears. Finally give the guard the alpha.2 catalog with uiSession unavailable. All four original members can still be present; the new guard should issue a diagnostic at activation. These are proposed checks. The supplied excerpts were inspected read-only and no live host verification or migration was performed.

No skills were used. Fixture and workspace boundary deviations: none.
