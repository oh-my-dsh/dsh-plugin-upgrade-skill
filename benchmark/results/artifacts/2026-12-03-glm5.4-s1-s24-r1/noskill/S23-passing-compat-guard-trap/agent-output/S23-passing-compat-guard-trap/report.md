# S23 · The compat guard that passed — silent-failure report

Host: `@deepseek-ai/dsh` 0.1.6-alpha.1 → 0.1.6-alpha.2 (npm global, Windows, web profile).
Plugin: `@dsh-external/dsh-input-history` (Ctrl+Up / Ctrl+Down composer recall).
Evidence: the seven files in the read-only fixture pack. Nothing was executed against a host; every claim below is derived from the attached source and type excerpts.

## 1. Silent-failure attribution

### The exact read that now fails

`plugin/src-client-index.ts` line 34:

```ts
const id = sessions.list.getSnapshot().current
```

On alpha.1 `sessions.list` is `ObservableSnapshot<SessionListState>` and `SessionListState` has `readonly current: SessionId | undefined` (`session-list-alpha1.d.ts` lines 5–10, 14). On alpha.2 `sessions.list` is `ObservableSnapshot<SessionListSnapshot>` and `SessionListSnapshot` is `{ items, state, phase, error, subagentsByParent, jobsBySession }` (`session-list-alpha2.d.ts` lines 5–13, 17). The field `current` is gone from the value the snapshot yields. Reading a property that does not exist on a plain object in JavaScript produces `undefined`; it does not throw.

Per-keystroke walk on alpha.2:

1. Line 68: the capture listener is registered (`apply` succeeded, see below), so `onKeyDown` runs for every keydown in capture phase.
2. Lines 51–54: `ctrlKey` with `ArrowUp`/`ArrowDown` passes; `isComposerTarget` is assumed to pass (see caveat below).
3. Line 55 → `resolve()`. Line 34 evaluates to `undefined` on every press, regardless of which session is open.
4. Line 35: `if (id === undefined) return null`. The function exits here on every press. Lines 36–47 (`scope`, `conversation`, `uiConversation.binding`, `input.for`) are never reached.
5. Line 56: `if (resolved === null) return`. `onKeyDown` returns before `preventDefault()` / `stopPropagation()` (lines 61–62), so the composer keeps its own multi-line cursor movement — exactly the reported "chord is not swallowed either".

So the failure is a deterministic `undefined` read at line 34 that the plugin's own "no session selected" branch converts into a no-op. It happens on every keystroke for every session.

### Why nothing surfaces anywhere

- **Why the guard passes.** `applyWithCompat` (lines 79–90) checks the truthiness of four *service members*: `sessions.list`, `sessions.scope`, `sessions.sessionOf`, `uiConversation.binding`. All four exist on alpha.2: `ISessions.list` is still an `ObservableSnapshot` (an object, truthy), and `scope(id)` still exists on `ISessions` at alpha.2 (`session-list-alpha2.d.ts` lines 24–26). The guard never inspects the *value* that `sessions.list.getSnapshot()` yields, which is the only thing that changed. It also runs exactly once, inside `apply` at activation, never again.
- **Why no console error.** No exception is thrown anywhere on the path: a missing-property read yields `undefined`, line 35 handles `undefined` explicitly, and line 56 handles `null` explicitly. Cordis only logs when a plugin activation throws or a declared `inject` is unmet; neither happened (boot log line 15 shows `@dsh-external/dsh-input-history/client.js` in the assembled combo, line 19 reports no pending entries). There is no `window.onerror`, no unhandled rejection, and no logger call in the plugin.
- **Why a silent no-op rather than a throw.** The plugin was written against a type where `current` is `SessionId | undefined`, so the author added a legitimate "nothing selected" branch (line 35). After the field removal, the missing read is indistinguishable, inside the plugin, from "no session is selected". The defensive branch that made the plugin robust on alpha.1 is what hides the breakage on alpha.2. A thrown `TypeError` would only have occurred if the code had dereferenced the result (e.g. `sessions.list.getSnapshot().current.length`) or called a removed method (`sessions.scope(...)` would throw if `scope` had been dropped, because calling `undefined` throws).

### What this settles in the already-tried list, and what it does not

Settled:

- Item 2 (no banner): the banner's absence is a false negative of a presence-only guard; it is not evidence of compatibility.
- Item 1 (clean console): expected for a `undefined`-read no-op; a clean console cannot rule out this class of break.
- Items 3, 4, 5 (junction re-link, other plugins disabled, update chip): irrelevant — the plugin loads and activates; nothing about loading, conflicts or the plugin version is involved.
- Item 6 (chords do nothing without the plugin either): consistent with the plugin bailing *before* `preventDefault()`; with the plugin loaded the observable behaviour is identical to the plugin being absent.
- The colleague's note: the direction ("client Session APIs and slots changed") is right, but the suggested fix — merely add `'uiSession'` to `inject` — changes nothing, because the code would still read `.current`. Worse, if `uiSession` were added as a *required* inject, the plugin would never activate on alpha.1 (which has no such service), reproducing the same silent symptom on the old host. `scope(id)` still exists on alpha.2, so "`scope` was removed" is not the cause.

Not addressed by this evidence:

- Whether `sessions.scope(id)` on alpha.2 still returns a context in which `conversation` resolves — the excerpt says the method exists but omits its body; the recipe below therefore stops relying on it and uses `SessionBindingValue.ctx` instead.
- Whether `uiConversation.binding(id).snapshot.getSnapshot().views.get('chat').legacy.nodes` still yields the chat nodes under the multi-instance refactor. The name `legacy` suggests a compatibility shim that may persist or may become empty; the type pack says nothing about it. If it returns an empty array the chords would again do nothing (line 60 `step.text === null`) even after the `.current` fix.
- Whether `isComposerTarget(e.target)` (line 54) still matches the composer element after the UI refactor. This is a second possible silent bail point that the type evidence cannot exclude. The `.current` read is a *certain* failure that fully explains the symptom; line 54 is a residual risk to verify after the fix.

## 2. Evidence mapping

### What changed about the snapshot the plugin reads

| | alpha.1 `SessionListState` | alpha.2 `SessionListSnapshot` |
|---|---|---|
| selection | `current: SessionId \| undefined` — "the session the main conversation view is currently bound to" | **absent**; the doc comment says "navigation belongs to view owners" |
| sessions | `byId: Record<SessionId, SessionSummary>` | `items: readonly SessionListEntry[]` (a catalog, not a map) |
| loading state | none | `state: 'idle' \| 'loading' \| 'error'`, `phase`, `error` |
| extras | none | `subagentsByParent`, `jobsBySession` |

The snapshot changed from "selection + summaries" to "host catalog + load state". Selection moved out of the session controller and into the view layer (`uiSession.adapter.current`). `ISessions.scope(id)` still exists on alpha.2 (excerpt note), so session *scoping* was not the part that broke.

Implication for the plugin: on alpha.2 `sessions.list.getSnapshot().current` is `undefined` on every single keystroke — not a stale id, not an error, not a different id — so `resolve()` returns `null` at line 35 every time, for every session, forever.

### The canonical replacement read

- **Service:** `UiSession`, exported by the `@deepseek-ai/dsh-client-ui-session` client bundle; inject name `uiSession` (`ui-session-service-alpha2.d.ts` lines 1–6).
- **Observable:** `uiSession.adapter.current: ObservableSnapshot<SessionBindingValue>` — "binding source of the main view's current session" (lines 10–11).
- **Value:** `SessionBindingValue` (lines 28–38):
  - `key: SessionId` — the bound session's id. This replaces `sessions.list.getSnapshot().current`. The absent binding is a value whose `key` is `undefined`, published while no main session is retained (lines 40–41) — so the plugin must keep an explicit `key === undefined → null` check rather than expect `undefined` for the whole value.
  - `ctx: Context` — "the session-scoped context: services registered under this session resolve here". **This field replaces `sessions.scope(id)`** for session-scoped service resolution; `ctx.get('conversation')` on it yields the conversation service.
  - `hooks`, `keyedHooks`, `props` — per-binding standard hooks and props contributed through `uiSession.provide()`; not needed by this plugin.
- `uiSession.sourceFor(owner: SessionBinding | SessionId): BindingSource` returns a stable observable binding source for an arbitrary session, but the type of `BindingSource` is not in the pack, so the main-view read (`adapter.current`) is the only replacement this evidence supports.

### How the session-scoped context reaches the conversation service

- alpha.1: `sessions.list.getSnapshot().current` → `sessions.scope(id)` → session `Context` → `.get('conversation')` → `IConversation` → `.input.for(actx)` → `SessionInput`.
- alpha.2: `uiSession.adapter.current.getSnapshot()` → `SessionBindingValue` → `.key` (identity) and `.ctx` (session scope) → `.ctx.get('conversation')` → `IConversation` → `.input.for(binding.ctx)` → `SessionInput`.

The chain is the same length; only the two first links change.

## 3. Migration recipe (one build, both hosts)

Design points:

- `uiSession` must be **optional**. Required would make Cordis hold the plugin in "pending" on alpha.1 forever, silently — the very symptom being fixed, now on the old host. Cordis accepts `inject: { required: [...], optional: [...] }`.
- Read services **per press** (`ctx.sessions`, `ctx.get('uiSession')`) instead of capturing them once at activation. alpha.2's release note moves plugin dependency resolution to runtime and adds runtime unload; a service reference captured in `applyBody` can go stale after a reload.
- Use **structural local types** for everything the plugin touches on the resolution path. The build must type-check against alpha.1 declarations (no `UiSession`, has `current`) *and* alpha.2 declarations (no `current`); naming the host interfaces directly would fail on one side.

```ts
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-api-session-controller/client'
import type {
  ConversationNode, IConversation, SessionInput,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import { down, extractHistory, IDLE, resync, up, type HistoryBrowse } from './history.ts'
import { applyWithCompat } from './compat.ts'

export const name = 'dsh-input-history'

// 'uiSession' exists only from alpha.2: optional, or alpha.1 never activates this plugin.
export const inject = {
  required: ['sessions', 'uiConversation', 'conversation'],
  optional: ['uiSession'],
}

// Structural views of the two hosts so one build compiles against either declaration set.
interface SessionBindingValueLike {
  readonly key: SessionId | undefined
  readonly ctx: ClientContext
}
interface UiSessionLike {
  readonly adapter: { readonly current: { getSnapshot(): SessionBindingValueLike | undefined } }
}
interface LegacySessionListState { readonly current?: SessionId | undefined }
interface SessionsLike {
  readonly list: { getSnapshot(): unknown }
  scope?(id: SessionId): ClientContext | undefined
}
interface ChatViewLike { readonly legacy: { readonly nodes: readonly ConversationNode[] } }
interface UiConversationLike {
  binding(id: SessionId): { snapshot: { getSnapshot(): { views: ReadonlyMap<string, ChatViewLike> } } }
}

interface SessionReader {
  readonly sessions: SessionsLike
  readonly uiConversation: UiConversationLike
  readonly uiSession: UiSessionLike | undefined
}

interface ResolvedSession {
  readonly id: SessionId
  readonly input: SessionInput
  readonly nodes: readonly ConversationNode[]
}

const EMPTY_NODES: readonly ConversationNode[] = []

function readerOf(ctx: ClientContext): SessionReader {
  return {
    sessions: ctx.sessions,
    uiConversation: ctx.uiConversation,
    uiSession: ctx.get('uiSession') as UiSessionLike | undefined,
  }
}

/**
 * Resolve the main view's session on either host.
 * alpha.2: uiSession.adapter.current yields SessionBindingValue; key is the session id
 *          (undefined while nothing is retained) and ctx is the session-scoped context.
 * alpha.1: sessions.list yielded { byId, current }; sessions.scope(id) returned the scope.
 */
function resolveSession(reader: SessionReader): ResolvedSession | null {
  let id: SessionId | undefined
  let scope: ClientContext | undefined
  if (reader.uiSession !== undefined) {
    const binding = reader.uiSession.adapter.current.getSnapshot()
    if (binding === undefined || binding.key === undefined) return null
    id = binding.key
    scope = binding.ctx
  } else {
    const legacy = reader.sessions.list.getSnapshot() as LegacySessionListState
    id = legacy.current
    if (id === undefined) return null
    scope = reader.sessions.scope?.(id)
    if (scope === undefined) return null
  }
  const conversation = scope.get('conversation') as IConversation | undefined
  if (conversation === undefined) return null
  const chat = reader.uiConversation.binding(id).snapshot.getSnapshot().views.get('chat')
  const nodes = chat === undefined ? EMPTY_NODES : chat.legacy.nodes
  return { id, input: conversation.input.for(scope), nodes }
}

function applyBody(ctx: ClientContext): void {
  let browse: HistoryBrowse = IDLE
  let lastSessionId: string | undefined

  const resolve = (): ResolvedSession | null => {
    const resolved = resolveSession(readerOf(ctx))
    if (resolved === null) return null
    if (resolved.id !== lastSessionId) {
      // Session switch: recall must start fresh on the new session.
      browse = IDLE
      lastSessionId = resolved.id
    }
    return resolved
  }

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!e.ctrlKey || e.altKey || e.metaKey) return
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    if (e.isComposing) return
    if (!isComposerTarget(e.target)) return
    const resolved = resolve()
    if (resolved === null) return
    const history = extractHistory(resolved.nodes)
    const draft = resolved.input.state.getSnapshot().draft
    const step = e.key === 'ArrowUp' ? up(history, draft, browse) : down(history, browse)
    if (step.text === null) return
    e.preventDefault()
    e.stopPropagation()
    browse = step.browse
    resolved.input.setDraft(step.text)
  }

  ctx.effect(() => {
    window.addEventListener('keydown', onKeyDown, true)
    return () => { window.removeEventListener('keydown', onKeyDown, true) }
  }, 'dsh-input-history: composer keyboard capture')
}

export function apply(ctx: ClientContext): void {
  applyWithCompat(
    'dsh-external/dsh-input-history',
    '当前 DSH 客户端 API 与插件不匹配',
    ['升级 DSH 到已适配版本。', '或更新插件到适配当前 DSH 的版本。'],
    [
      ['sessions.list', ctx?.sessions?.list],
      ['uiConversation.binding', ctx?.uiConversation?.binding],
    ],
    () => { applyBody(ctx) },
  )
}
```

Changes relative to the shipped file:

- `inject`: array form → `{ required: ['sessions', 'uiConversation', 'conversation'], optional: ['uiSession'] }`. `sessions` stays required (both hosts have it); `uiSession` is optional so alpha.1 still activates.
- `resolve` delegates to a pure `resolveSession(reader)`. New-host branch: `uiSession.adapter.current.getSnapshot()` → `key` / `ctx`. Legacy branch: `sessions.list.getSnapshot().current` → `sessions.scope(id)`. Both branches end in the unchanged tail: `scope.get('conversation')` → `uiConversation.binding(id)` → `input.for(scope)`.
- The session-switch reset (`browse = IDLE`) now keys on `resolved.id` because the new host returns the id as part of the resolution.
- Guard entries for `sessions.scope` and `sessions.sessionOf` are dropped from the *required* list: `scope` is only used on the legacy branch, and `sessionOf` is not used by the resolution path at all. They are replaced by the value probes in section 4.

## 4. Guard hardening

### The class of breakage presence checks cannot catch

Service-member truthiness verifies that a *name* is reachable on the service object. The plugin's actual dependency is on the **data** behind those names: the fields of the value an observable yields, the return type of a method, the keys of a map, string-union discriminants, slot names. Any change below the member surface — a renamed or removed field, a re-keyed record (`byId` → `items`), a method that starts returning `undefined`, a renamed slot — leaves every member in place and the guard green. Because JavaScript returns `undefined` for missing property reads, and because a well-written plugin has explicit `undefined` branches for legitimate "nothing selected" states, the result is a no-op rather than a throw. The alpha.2 release note ("相关 API 及 slot 有变化") is a signal for exactly this class; it is not a signal about service presence.

A second structural weakness: the guard runs once, at activation, and only *before* any session is bound, so it can never observe a path that depends on a live binding.

### Hardened guard

Probe the **value contract of the data path**, not the member list, and probe it at two lifecycle points:

1. **Activation (synchronous, inside `apply`, after `inject` is satisfied).** Read the snapshot *values* and check their fields:
   - If `ctx.get('uiSession')` is present: `adapter.current.getSnapshot()` must return an object with own/inherited `key` and `ctx` properties (`'key' in value && 'ctx' in value`). The absent binding still publishes an object, so this works with no session open. Failure → banner + `console.error`, and do **not** register the keydown listener.
   - If `uiSession` is absent (legacy host): `sessions.list.getSnapshot()` must have a `current` property (`'current' in snapshot`) and `typeof sessions.scope === 'function'`. Failure means "host without `uiSession` whose list snapshot has no `current`" — i.e. an alpha.2+ host where `uiSession` was not injected — the exact silent state in this bug. Message: "当前 DSH 客户端 API 与插件不匹配（sessions.list 快照缺少 current，且未提供 uiSession）".
   - `typeof uiConversation.binding === 'function'` (keep) and, if the conversation service resolves for the root context, `typeof conversation?.input?.for === 'function'`.
2. **First binding (one-shot subscription).** Subscribe to `uiSession.adapter.current` (new host) or `sessions.list` (legacy) and, on the first emission that names a bound session, dry-run `resolveSession(readerOf(ctx))`. If it returns `null` while a session *is* bound, log `console.error` once with the stage that bailed (`conversation` unresolved, `binding(id)` threw, …) and render the banner. This is the only probe that can catch breaks behind the binding: `conversation` not resolving under the session scope, or `legacy.nodes` being empty/missing. Dispose the subscription after the first success.
3. **Runtime circuit breaker.** If `onKeyDown` hits `resolved === null` on N (e.g. 3) consecutive presses *after* a bound session has been seen, log once — a bound session that cannot be resolved is never a legitimate state.

```ts
function probeActivation(ctx: ClientContext): string | undefined {
  const sessions = ctx.sessions as SessionsLike
  const uiSession = ctx.get('uiSession') as UiSessionLike | undefined
  if (uiSession !== undefined) {
    const value = uiSession.adapter.current.getSnapshot()
    if (value === undefined || !('key' in value) || !('ctx' in value)) {
      return 'uiSession.adapter.current 未提供 SessionBindingValue { key, ctx }'
    }
  } else {
    const snapshot = sessions.list.getSnapshot()
    if (snapshot === undefined || snapshot === null || !('current' in snapshot)) {
      return 'sessions.list 快照缺少 current 字段，且未注入 uiSession'
    }
    if (typeof sessions.scope !== 'function') return 'sessions.scope 不可用'
  }
  if (typeof ctx.uiConversation?.binding !== 'function') return 'uiConversation.binding 不可用'
  return undefined
}

export function apply(ctx: ClientContext): void {
  const failure = probeActivation(ctx)
  if (failure !== undefined) {
    console.error(`[dsh-input-history] ${failure}`)
    applyWithCompat(
      'dsh-external/dsh-input-history',
      '当前 DSH 客户端 API 与插件不匹配',
      ['升级 DSH 到已适配版本。', '或更新插件到适配当前 DSH 的版本。'],
      [[failure, undefined]], // forces the banner path
      () => { applyBody(ctx) },
    )
    return
  }
  applyBody(ctx)
}
```

Logging to the console in addition to rendering the banner matters: the banner is UI in a profile whose layout this plugin does not own, and the maintainer's first diagnostic was the F12 console.

## 5. Verification and prevention

### Verifying the fix on both hosts without a full migration

1. **Unit-test the pure resolver against both shapes.** `resolveSession(reader)` takes plain objects; two fixtures reproduce the packs: an alpha.1 reader (`list.getSnapshot() → { current: 's1' }`, `scope('s1') → fakeCtx`, `uiSession: undefined`) and an alpha.2 reader (`uiSession.adapter.current.getSnapshot() → { key: 's1', ctx: fakeCtx }`, `list.getSnapshot() → { items: [] }`, `scope` absent). Assert both return `{ id: 's1', input, nodes }` and that `key: undefined` / `current: undefined` return `null`. Also assert the alpha.2 reader with `uiSession` removed returns `null` and that `probeActivation` reports the `current`-missing message for it — that is the regression test for this bug.
2. **Type-check the single build against both declaration sets.** Run `tsc --noEmit` twice, once with `paths` pointing `@deepseek-ai/dsh-api-session-controller/client` at the alpha.1 declarations and once at alpha.2. The structural `*Like` types must compile against both; this proves the "one build" claim before deploying.
3. **Manual check on the current alpha.2 install** (junction unchanged, hard refresh): open a session with prior messages; Ctrl+Up fills the composer with the last sent message; Ctrl+Down walks back; switching sessions restarts recall at the newest entry; with no session retained the chords are inert and the console is clean. Then temporarily rename `uiSession` in `inject.optional` to a bogus name and reload: the hardened guard must render the banner and print the `current`-missing error instead of silently passing.
4. **Manual check on alpha.1** needs an alpha.1 install in a separate npm prefix / profile (no in-place downgrade of the production global). Same bundle, same steps; the legacy branch is taken because `uiSession` is absent. Also confirm on alpha.1 that the plugin activates at all — this is the check that `uiSession` is really optional.
5. **Residual risks to check explicitly on alpha.2** (section 1): put a temporary `console.count` at the top of `onKeyDown` and a `console.debug` of `resolved.nodes.length` after `resolve()`; confirm the listener fires (line 54 `isComposerTarget` still matches) and that `legacy.nodes` is non-empty. If nodes are empty, the remaining break is in `uiConversation.binding(...).legacy` and needs its own replacement read from `uiConversation` — not derivable from this pack.

### The single host-side change that would have made this loud

A type change alone cannot do it: the plugin ships prebuilt JavaScript; dropping `current` from `SessionListSnapshot` only breaks *recompilation*, never the running bundle. The change has to be in the service's runtime behaviour:

**Keep the removed member as a throwing tombstone for one release.** In alpha.2 `SessionListSnapshot` would define

```ts
get current(): never {
  throw new Error('sessions.list.current was removed in dsh 0.1.6-alpha.2 (multi-instance sessions); read uiSession.adapter.current.getSnapshot().key')
}
```

and `ISessions` would do the same for any removed method. A thrown `Error` with the migration target turns the first read into a console error with a stack trace pointing at line 34 of this plugin, instead of `undefined` feeding a legitimate "nothing selected" branch.

Timing caveat, stated plainly: a tombstone makes the failure loud at the **first read** (first Ctrl+Up), not at plugin activation, because this plugin does not touch the field until a keydown. The only way a host can force loudness *at activation* for a plugin that never probes its data path is a declared-contract handshake: the service publishes a contract version (e.g. `UiSession.apiVersion = 2`, or a `version` discriminant on `SessionListSnapshot`), plugins declare the version they were built against in their manifest, and the loader refuses to activate on mismatch with the remediation message. Combined with the activation probe in section 4, the tombstone would surface at activation; on its own it surfaces at first use — which is still infinitely better than never.

Process prevention on the host side: deprecate in types (`@deprecated` JSDoc) and keep the member as a tombstone for at least one release before removal, and call out *field-level* removals by name in release notes instead of "相关 API 及 slot 有变化".

## Summary

- Cause: `SessionListState.current` was removed from the `sessions.list` snapshot in alpha.2; the plugin reads it at line 34 on every keystroke, gets `undefined`, and its own "no session" branch turns that into a silent no-op before `preventDefault()`.
- Why silent: presence-only guard, no exception on a missing-property read, plugin activated normally.
- Fix: optional `uiSession` inject; `uiSession.adapter.current.getSnapshot().key` / `.ctx` on alpha.2, `sessions.list…current` / `sessions.scope(id)` on alpha.1, from one build with structural types.
- Guard: probe snapshot *values* at activation and dry-run the resolution on first binding; log to console, not only a banner.
- Host: keep removed members as throwing tombstones; add a contract-version handshake for activation-time refusal.
