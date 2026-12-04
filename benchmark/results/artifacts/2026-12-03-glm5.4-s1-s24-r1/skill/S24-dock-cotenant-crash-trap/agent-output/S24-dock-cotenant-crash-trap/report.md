# S24 · The Dock That Vanished Together — diagnosis report

Mode: A · inspect (read-only). Host: dsh web on Windows, npm global,
`@deepseek-ai/dsh` 0.1.6-alpha.1 → 0.1.6-alpha.2, six junction-linked external client plugins.
Corridor card that governs this failure: **DSH-0.1.6-A2-02** (skill reference
`references/v0.1.6-alpha.2.md`); a second card, **DSH-0.1.6-A2-01**, matters for the
verification section. Nothing under `fixture/` or `skills/` was modified.

## 1. Culprit attribution

**Plugin A (session-progress, `dsh-external/dsh-ui-progress`) fails, not plugin B.**

- Exact call: `SessionProgressBar` at `plugin://dsh-external/dsh-ui-progress/lib/client.js:219:41`,
  the line `useSessionPendingInteraction(interactions => interactions)` in the excerpt. On
  alpha.2 the slot runtime hands the component a props object in which
  `useSessionPendingInteraction` is `undefined`; calling it throws
  `TypeError: useSessionPendingInteraction is not a function`. The component calls it
  unconditionally, before any `null` return, so the throw happens on every render of the
  entry (the `session === undefined` guard at the top does not protect it).
- Why now: the `conversation.input.dock` slot itself did not change between the two
  contracts. What changed is the **standard kit** — the `GlobalStandardProps` that
  `@deepseek-ai/dsh-client-ui-session` merges into every slot after the multi-instance
  refactor (DSH-0.1.6-A2-01). Diffing the two `.d.ts` excerpts:

  | prop | alpha.1 | alpha.2 |
  |---|---|---|
  | `useConversation` | yes | yes (unchanged) |
  | `useSessions` | yes | yes (kept; its snapshot no longer carries `current`, A2-01) |
  | `useSessionPendingInteraction` | yes — `ReadonlyMap<SessionId, SessionPendingInteraction>` | **removed** |
  | `useSessionStatus` | — | **added** — `ReadonlyMap<SessionId, SessionStatus>` with `running`, `completionUnread`, `pendingInteraction` |
  | `useSessionRetainInfo` | — | **added** — reference counts (`retainedBy.mainView`) |
  | `useProjection`, `useInput`, `inputActions` | yes | yes (unchanged) |

  Plugin A was compiled against the alpha.1 `PropsRuntime<'conversation.input.dock'>`
  type and never typechecked against alpha.2, so TypeScript could not flag the removed
  seat; at runtime the destructured prop is simply `undefined`. On alpha.1 it existed,
  which is why "everything worked this morning".
- Plugin B is innocent of *this* error: its `AttachmentChips` "uses NO standard-kit hooks
  at all", reads only its own injected state, and the console shows exactly one error,
  located in A.

**Why the innocent co-tenant disappears with it — the mechanism.**

React error boundaries are **subtree-scoped**: an uncaught throw during render unmounts
every sibling under the nearest boundary, not just the throwing component. From
`dock-render-tree.md`, the alpha.2 conversation package mounts *all* `input.dock` entries
as siblings inside a single `DrawerErrorBoundary name="input.dock"`:

```
<InputDock>
  <DrawerErrorBoundary name="input.dock">   ← one boundary for the whole list
    <DockEntry id="dsh-paste-input-dock" />  (B, order 5)   ← unmounted by A's throw
    <DockEntry id="progress" />               (A, order 20)   ← throws
  </DrawerErrorBoundary>
</InputDock>
```

and "`DockEntry` itself adds no boundary of its own". So the boundary catches A's
TypeError, switches to its fallback (`null`), and in doing so **unmounts the entire
boundary subtree — including B's already-mounted, healthy entry**. The console line
`[dsh:slots] input.dock boundary fallback active (session s-7f3a); unmounted entries:
dsh-paste-input-dock, progress` is the host saying exactly that: two entries were removed,
one error. The boundary "resets on the next session switch", so the chips stay gone for
the rest of the session even after the paste toast.

**Why the attach button survives while the chips do not.** The attach button is registered
in a *different slot*, `conversation.input.left`, which has its own boundary:
`<DrawerErrorBoundary name="input.left">`. A's throw never reaches that subtree, so
`input.left: 1 entry mounted (dsh-paste-input-button)` stays up. B has two surfaces in two
slots; only the one that shares a boundary with A is affected. That asymmetry is the
cleanest confirmation that the problem is slot adjacency, not B's code.

## 2. The experiment

The maintainer disabled plugin A from the plugin list and refreshed → B's chips came back
immediately; re-enabled A → chips gone again.

**What it proves.** This is a controlled A/B/A reversal with one variable (A enabled).
It establishes that A's presence is **necessary and sufficient** for B's symptom on this
host: with A absent, B's entry mounts and renders; with A present, it does not. Combined
with the single console error and the render tree, it pins the fault on A's render path
and refutes "B is broken" — the same B build works the moment A leaves the shared boundary.

**What it does not prove.**

- *It does not prove plugin B is bug-free on alpha.2.* The experiment only shows B's
  **chip rail renders once mounted**. B's *other* alpha.2 risk is outside the dock:
  DSH-0.1.6-A2-01 removed `SessionListState.current`, and the card's first-hand evidence
  is literally "a paste/drop attachment plugin raised 请先打开一个会话 on every paste
  after the host upgrade". The report's detail that "the paste itself is intercepted
  (a toast appeared once)... the paste toast did not reappear after the first attempt" is
  consistent with B's event-time session resolution returning `undefined` on alpha.2. That
  is a separate defect the disable experiment cannot see, because it never exercised a
  successful paste with the chips mounted.
- *It does not prove the strip crash is the only dock problem.* With A enabled, the
  boundary fallback unmounts every `input.dock` entry, so any *other* entry that would
  also throw on alpha.2 is masked — it is never rendered long enough to fail. And with
  A disabled, the remaining entries mount, but the experiment only checked B's chips,
  not the other four plugins' dock entries or the strip itself. "Exactly one error"
  means one error *reached the boundary before it fell back*; it is not a clean bill for
  the rest of the dock.
- It also says nothing about alpha.1 — only about alpha.2 with A toggled.

**Why reinstalling plugin B could never have helped.** The defect is not in B's bytes. B's
  package did not change between the working morning and the failure; what changed is the
  host's standard kit (A2-02). Reinstalling the same B from its mirror tag reproduces the
  same code against the same changed host, and A's throw still unmounts B's entry. The
  reinstall also cannot affect A: the two are separate packages, and the only coupling is
the shared `DrawerErrorBoundary`. Fixing or reinstalling the tenant that does not throw
  is a no-op for a subtree-level unmount caused by the tenant that does.

**What is wrong with the colleague's theory.** "alpha.2 changed slot props, both plugins
use a removed prop, fix both registrations" fails on three facts:

1. The `conversation.input.dock` slot declaration is unchanged on both tags; only the
   global standard-kit props changed (A2-02). The *registrations* (`name`/`id`/`order`,
   wrapped in `slots.inject`) are correct for both plugins and are not what throws.
2. B's `AttachmentChips` uses no standard-kit hooks, so it cannot be hitting a removed
   prop. The console has one error and it names A.
3. The experiment separates the two: B renders fine without A. "Hit twice" predicts two
   independent failures and no recovery when A is removed; the observed recovery refutes it.

The theory commits the exact error this task warns about: attributing a co-tenant crash to
both tenants because both are missing from the screen.

## 3. The fix

The pending state on alpha.2 comes from **`useSessionStatus`** — a selector hook over
`ReadonlyMap<SessionId, SessionStatus>`, where each record carries `running`,
`completionUnread` and `pendingInteraction`. The alpha.1 read
`useSessionPendingInteraction(s => s.get(sessionId))` maps to
`useSessionStatus(s => s.get(sessionId)?.pendingInteraction)`. Because the props set is
fixed per host, the branch below is stable across renders (the same hook is called in the
same order on every render of a given host), so the Rules of Hooks hold in practice.

Corrected component (only the attention-state block changes; the registration stays as
it is):

```tsx
import type { SessionId, SessionPendingInteraction } from '@deepseek-ai/dsh-client-ui-session';

type PendingMap = ReadonlyMap<SessionId, SessionPendingInteraction>;

/**
 * Pending interactions keyed by session id on whichever seat the host supplies.
 * alpha.1: useSessionPendingInteraction. alpha.2: useSessionStatus(...).pendingInteraction.
 * A host that supplies neither yields an empty map (see degrade note below).
 */
function usePendingBySession(
  props: { useSessionPendingInteraction?: (sel: (m: PendingMap) => PendingMap) => PendingMap;
           useSessionStatus?: (sel: (m: ReadonlyMap<SessionId, { pendingInteraction?: SessionPendingInteraction }>) => unknown) => unknown },
): PendingMap {
  // Stable per host: exactly one of the two hooks is chosen on every render.
  if (props.useSessionStatus !== undefined) {
    const status = props.useSessionStatus(m => m);
    return pendingFromStatus(status);
  }
  if (props.useSessionPendingInteraction !== undefined) {
    return props.useSessionPendingInteraction(m => m);
  }
  return EMPTY_PENDING;
}

const EMPTY_PENDING: PendingMap = new Map();

function pendingFromStatus(status: unknown): PendingMap {
  // Selector returned the whole map; project it to pending interactions once.
  const out = new Map<SessionId, SessionPendingInteraction>();
  for (const [id, rec] of status as ReadonlyMap<SessionId, { pendingInteraction?: SessionPendingInteraction }>) {
    if (rec.pendingInteraction !== undefined) out.set(id, rec.pendingInteraction);
  }
  return out;
}

export function SessionProgressBar({
  session, sessionId, t, useConversation, useProjection, useSessions,
  useSessionPendingInteraction, useSessionStatus,
}: SessionProgressBarProps) {
  if (session === undefined || session === null) return null
  const chat = useConversation(conversation => conversation.views.get('chat'))
  const legacy = chat?.legacy ?? EMPTY_LEGACY
  const todos = useProjection('todos')
  const toolName = runningTool(legacy)
  const running = session.running
  // ... percent / turn / elapsed / eta derivation unchanged ...

  // Attention state: optional seat. Falls back to "no pending" rather than throwing
  // so a host without either hook keeps the rest of the strip (and its dock co-tenants).
  const pendingBySession = usePendingBySession({ useSessionPendingInteraction, useSessionStatus })
  const ownPending = pendingKindOf(pendingBySession.get(sessionId)?.kind)
  const subPending = subagentPendingState(
    useSessions(s => s.byId), pendingBySession, sessionId)
  const pending = ownPending !== null || subPending.approvals > 0 || subPending.questions > 0

  const subRunning = subagentRunningCount(useSessions(s => s.byId), sessionId)

  return (
    <div className={css.bar} data-pending={pending || undefined}>
      {/* state text, fill bar, todos percent, token chip, elapsed/eta */}
    </div>
  )
}

// Registration unchanged (already correct):
//   ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
//     { name: 'conversation.input.dock', id: 'progress', order: 20, locale: NS },
//     SessionProgressBar,
//   ))
```

Notes on the code:

- The type of `SessionProgressBarProps` must be widened so the two seats are optional
  (`Partial<...>` over those two keys) and rebuilt against the alpha.2 cohort; otherwise
  `tsc` still believes `useSessionPendingInteraction` is required and present.
- Selecting the whole map (`m => m`) keeps the derivation identical to the original;
  a narrower per-session selector (`m => m.get(sessionId)`) would be cheaper but changes
  the subagent-subtree walk, which needs the full map.

**What degrades on a host that supplies neither hook, and what keeps working.**

- Degrades: the **attention / pending indicator** — `data-pending` on the strip, i.e.
  the highlight for this session's own pending approval/question and for pending
  interactions in the subagent subtree (`subagentPendingState`). With `EMPTY_PENDING`,
  `ownPending` is `null`, `approvals`/`questions` are `0`, so `pending` is `false`: the
  strip simply never lights up as "waiting on you".
- Keeps working: running-state text, tool name (`useConversation` + `runningTool`), todos
  percent (`useProjection`), token chip, elapsed/ETA, and the subagent `subRunning`
  count (`useSessions`) — all of those seats are present on both contracts and are
  untouched by the fix. The strip itself renders on every host.

**Why the degradation must be silent rather than throwing.**

1. *Blast radius.* In this dock, a throw is not a local failure: it unmounts every
   sibling under `DrawerErrorBoundary name="input.dock"`. The pending highlight is a
   cosmetic enhancement; trading the whole composer dock (and every co-tenant's entry)
   for it is never the right exchange. A render function must be total.
2. *It is a known host state, not a misconfiguration.* "Misconfiguration fails loud"
   applies to composition and required referents the plugin declared. An optional seat
   the host does not supply is a documented property of older/other hosts (A2-02 says
   exactly this: "degrade to an empty state when neither is present"). There is nothing
   for the user to fix — no config, dependency or row is wrong — so a loud failure would
   be noise that happens to take down unrelated plugins.
3. *The host already fails loud on behalf of the tenant.* If the tenant throws, the host
   logs `[dsh:slots] ... boundary fallback active; unmounted entries: ...`. That message
   attributes the *boundary*, not the culprit, which is how this bug report started with
   two missing plugins and a reinstall of the wrong one. A silent, correct degradation
   avoids producing that misleading signal at all.

## 4. Multi-tenant hygiene

**What a dock tenant should do so its own crash cannot take down co-tenants.**

- **Never call a standard-kit seat unconditionally.** Treat every prop that is not in
  the slot's own declared kit as optional: branch on presence (as above), or resolve it
  via a capability lookup that can return `undefined`. Check the corridor card for every
  host upgrade before shipping — the breaking change here was in a *type* file, not a
  runtime message.
- **Wrap the entry's own subtree in a per-entry error boundary.** Register a component
  whose root is `<StripErrorBoundary fallback={null}>` around the real content, so a
  throw inside the strip is caught *inside* `DockEntry` and never reaches the shared
  `DrawerErrorBoundary`. The fallback should render nothing (or a minimal placeholder)
  and log one attributed line (`[progress] render failed: ...`) so the console names
  the tenant, not the boundary.
- Keep registrations `slots.inject`-wrapped and pass only `name`/`id`/`order` — already
  correct for both plugins here; a bare `register` is a different failure mode.
- Keep effects/listeners disposed cleanly so the host can actually unload the entry
  (relevant on alpha.2 where link-installed plugins are toggled through the plugin list,
  A2-03).
- Rebuild and typecheck against the new cohort on every host upgrade; the alpha.2
  `.d.ts` would have flagged this at build time.

**What the host could change so one entry's failure isolates to that entry.**

- Move the boundary **into `DockEntry`**: one `DrawerErrorBoundary` per entry (per
  `DockEntry`/`SlotEntry`), so the fallback replaces only the failing child and its
  siblings stay mounted. The list slot then renders `null` in place of the failed entry,
  and the `[dsh:slots]` log names the entry id that failed.
- Alternatively keep the shared boundary but add an intermediate boundary per entry in the
  list renderer, with a per-entry `onError` that reports attribution and keeps the
  fallback `null`.

**The trade-off the host faces.** Granularity versus diagnosability and consistency:

- A single boundary per slot is cheap and gives one coherent fallback for a group of
  entries that share a session scope and are meant to be laid out together; when
  something is broken, the whole group goes, and the user sees a consistent state
  rather than a half-populated dock with a hole in the ordering.
- Per-entry isolation keeps the healthy entries, but it means a broken tenant can sit
  invisibly as a blank slot (users may not notice anything is missing), increases the
  component count per slot, and requires per-entry fallback/reset semantics — the
  current boundary resets on session switch, and per-entry boundaries would need the
  same rule applied N times. The host also has to decide whether an isolated failure
  shows a placeholder, nothing, or a dismissable notice.
- The right balance for a composer dock, where entries are independent and mostly
  cosmetic, is per-entry isolation plus an attributed log line; the current design buys
  a tidy "all or nothing" fallback at the cost of exactly the cross-tenant collateral
  seen here.

## 5. Verification

**Restore both entries without a host restart.** This is a client-face change: the
client bundle is re-fetched by the browser on every refresh, and only the host half
needs a restart when it changes. Plugin A is junction-linked, so editing its source
*is* editing the installed copy — no copy step (and never a `Copy-Item` into the
profile `node_modules`). Procedure:

1. Apply the fix in A's source, rebuild A's client bundle (its own build script), and
   typecheck against the alpha.2 cohort so the widened props compile.
2. Hard-refresh the browser (no host restart). Confirm the host boot manifest still
   advertises A's client artifact and that the browser fetched the new bundle (no 200
   from a stale cached copy — check the artifact hash or a bumped version constant).
3. F12: no `TypeError`, and no `[dsh:slots] input.dock boundary fallback active` line.
   React DevTools: under `<InputDock>` both `<DockEntry id="dsh-paste-input-dock">` and
   `<DockEntry id="progress">` are mounted as children of the boundary, and
   `input.left: 1 entry mounted (dsh-paste-input-button)` still appears.
4. Behaviour: the progress strip renders with running state, tool name, todos % and
   token chip during a turn. Paste a file: the chip rail renders above the composer.
   Toggle a pending approval in the session: on alpha.2 the strip's `data-pending` is set
   (the `useSessionStatus` path). Switch sessions and confirm the strip follows.
5. Both-hosts check (regression for the dual-host branch): on an alpha.1 host the same
   build renders and `data-pending` still lights via `useSessionPendingInteraction`.

**Regression that must be covered for plugin B specifically.** The disable experiment
never exercised a paste with the chips mounted, and A2-01 names B's exact plugin class
as a victim of `SessionListState.current` removal. So, independently of the dock fix:

- Paste (and drag-drop) a file into the **main view** with a session open, several times
  in a row: every paste must produce a chip; the "toast appeared once then never
  reappeared" symptom must be gone. If B resolves the current session via
  `sessions.list.getSnapshot().current` or `useSessions(s => s.current)`, that read is
  `undefined` on alpha.2 and B needs the A2-01 migration (`ctx.uiSession.adapter.current`
  → `key`, or the `retainedBy.mainView > 0` row), not a reinstall.
- Switch the main-view session and paste again; the chip must attach to the new session.
- With no session open, paste must be a no-op or a clear message — not a throw, and not
  a chip attached to the wrong session.
- Confirm the attach button (`input.left`) and the chip rail (`input.dock`) stay in sync:
  removing a chip via the rail updates what the attach flow submits.
- Re-run the A/B toggle once more after the fix: enabling A must no longer unmount B's
  entry (`[dsh:slots]` prints no fallback).

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md`
- `skills/plugin-upgrade/references/v0.1.6-alpha.2.md` (DSH-0.1.6-A2-01 … A2-04)
- `skills/plugin-upgrade/references/troubleshooting.md`

Fixture files read: `README.md`, `symptom-report.md`, `console-excerpt.txt`,
`tried-notes.txt`, `plugin-a/SessionProgressBar-excerpt.tsx`,
`plugin-b/dock-entry-excerpt.md`, `host-types/slots-contract-alpha1.d.ts`,
`host-types/slots-contract-alpha2.d.ts`, `host-types/dock-render-tree.md`.
