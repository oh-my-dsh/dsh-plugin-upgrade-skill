# S24 · The Dock That Vanished Together — Analysis Report

## 1. Culprit attribution

**Failing plugin: plugin A (`dsh-ui-progress`, the session-progress strip).**

**Exact call:** `SessionProgressBar` → `useSessionPendingInteraction(interactions => interactions)`
(`plugin://dsh-external/dsh-ui-progress/lib/client.js:219:41`). The console shows
`Uncaught TypeError: useSessionPendingInteraction is not a function`, thrown synchronously
from inside the component body during render, before any other hook in that line runs.

**Why now:** the slot runtime hands every `conversation.input.dock` entry a *standard kit* of props.
Comparing the two sealed contracts:

| alpha.1 `SessionStandardProps` | alpha.2 `SessionStandardProps` |
|---|---|
| `useConversation`, `useSessions`, **`useSessionPendingInteraction`**, `useProjection`, `useInput`, `inputActions` | `useConversation`, `useSessions`, **`useSessionStatus`**, **`useSessionRetainInfo`**, `useProjection`, `useInput`, `inputActions` |

alpha.2 (multi-instance refactor, session kit merged with `GlobalStandardProps` from
`@deepseek-ai/dsh-client-ui-session`) **removed `useSessionPendingInteraction`** and folded per-session
pending state into `useSessionStatus`, whose `SessionStatus` carries a `pendingInteraction` field alongside
`running` and `completionUnread`. Plugin A's bundled `lib/client.js` was built against the alpha.1 kit,
so on alpha.2 the prop is simply `undefined`; calling it throws a `TypeError` during render.

Plugin A's strip therefore never returns JSX. Because the component throws during render, React
unmounts the nearest error-boundary subtree and renders the fallback.

**Why the innocent co-tenant (plugin B's chip rail) disappears too:**

- Mechanism: **shared error boundary over a list slot**. Per `dock-render-tree.md`, `InputDock` wraps ALL
  `conversation.input.dock` `DockEntry` children in a single `DrawerErrorBoundary name="input.dock"`.
  `DockEntry` adds no boundary of its own. A throw in ANY entry is caught at the *slot* level, and
  `getDerivedStateFromError` → `null` tears down every sibling in that slot. The console confirms it:
  `[dsh:slots] input.dock boundary fallback active (session s-7f3a); unmounted entries: dsh-paste-input-dock, progress`.
- Plugin B's chips rail (`dsh-paste-input-dock`, order 5) is mounted in the SAME list slot *before* `progress`
  (order 20), so it is unmounted with the boundary even though its own render path never throws
  (it uses no standard-kit hooks at all; only its own injected `remove`/`add` state).
- **Why the attach button survives:** `AttachButton` is registered in a DIFFERENT slot —
  `conversation.input.left` — which has its own `DrawerErrorBoundary name="input.left"`. Boundaries
  isolate per slot, not per entry, so the `input.dock` fallback does not reach `input.left`:
  `[dsh:slots] input.left: 1 entry mounted (dsh-paste-input-button)`.

## 2. The experiment

**Experiment:** disable plugin A → plugin B's chips return immediately; re-enable A → chips vanish again.

**What it proves:**
- The chips' disappearance is **caused by plugin A's presence** in the same dock slot; the effect is
  deterministic and reproducible (toggle on/off matches symptom on/off).
- Plugin B's registration, slot wiring, injected state and render path are **able to work** on alpha.2's host,
  because they render correctly the moment A stops throwing. The root cause is a co-tenant crash
  propagating through the shared `input.dock` boundary, not a defect in B.
- It localizes the fault to A's render: the single error names A's component and the removed hook.

**What it does NOT prove:**
- It does **not** prove plugin B is bug-free on alpha.2 in general. It only shows B renders in the *absence*
  of A. B could still have latent issues on other paths (keyboard chords, drag-drop, remove/add flows,
  its own slot on other hosts) that the experiment never exercised. Absence of a crash under one condition
  is not evidence of correctness.
- It does **not** prove the strip crash is the ONLY dock problem. It shows A's crash is *sufficient* to hide B.
  After fixing A, a second, independent dock fault (in B or in another of the six plugins) could surface —
  it was merely masked while the whole slot was in fallback. Verification (§5) must re-check every dock
  entry after the fix, not just B.

**Why reinstalling plugin B could never help:** B was never broken. Its bundle registered fine and threw
  nothing; the chips were being unmounted by the host's boundary fallback triggered by A's exception.
  Reinstalling an innocent tenant changes nothing about the exception source or the boundary scope.

**What is wrong with the colleague's "both plugins were hit" theory:** the alpha.2 change DID alter slot props,
  but the two plugins' exposure differs. Plugin B's `AttachmentChips` consumes **no standard-kit hooks** —
  only its own `inject` state — so a removed kit hook cannot affect it. Only plugin A dereferences the removed
  `useSessionPendingInteraction`. The single console error (one component, one call site) and the
  disable-experiment both contradict a double hit. "Fix both registrations" would leave the real bug in place.

## 3. The fix

State source on alpha.2: **`useSessionStatus`** supplies the pending state — `SessionStatus.pendingInteraction`
replaces the removed `useSessionPendingInteraction` map (plus `running` / `completionUnread` in the same hook).

Graceful degradation: detect whether the host supplies either hook. On a host that supplies **neither**, the
strip's **attention/pending highlight** (`data-pending`, own + subagent-subtree pending) degrades to `false`;
the **running state text, progress fill, todos percent, token chip and elapsed/eta** all keep working because
they derive from `useConversation`, `useProjection` and `session.running`, which are unchanged across both contracts.

```tsx
import type { SessionId } from '@deepseek-ai/dsh-client-ui-session'

export type SessionProgressBarProps =
  import('@deepseek-ai/dsh-client-ui-slots').PropsRuntime<'conversation.input.dock'>
  & PropsLocale<'progress'>

// The pending hook was renamed between host contracts. Accept either so one
// bundle runs on both; the attention state degrades silently when absent.
type PendingKit = {
  useSessionPendingInteraction?: (sel: (m: ReadonlyMap<SessionId, { kind: string }>) => unknown) => unknown
  useSessionStatus?: (sel: (m: ReadonlyMap<SessionId, { pendingInteraction?: { kind: string } }>) => unknown) => unknown
}

function ownPendingOf(sessionId: SessionId, kit: PendingKit): string | null {
  if (typeof kit.useSessionStatus === 'function') {
    const status = kit.useSessionStatus(m => m.get(sessionId)) as { pendingInteraction?: { kind: string } } | undefined
    return pendingKindOf(status?.pendingInteraction?.kind)
  }
  if (typeof kit.useSessionPendingInteraction === 'function') {
    const byId = kit.useSessionPendingInteraction(m => m) as ReadonlyMap<SessionId, { kind: string }>
    return pendingKindOf(byId.get(sessionId)?.kind)
  }
  return null // host supplies neither: no attention state, no throw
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

  // Attention state: resolved from whichever pending hook this host supplies.
  const kit: PendingKit = { useSessionPendingInteraction, useSessionStatus }
  const hasPendingHook = typeof useSessionStatus === 'function'
    || typeof useSessionPendingInteraction === 'function'
  const ownPending = ownPendingOf(sessionId, kit)
  const subPending = hasPendingHook
    ? subagentPendingState(useSessions(s => s.byId), sessionId, kit)
    : { approvals: 0, questions: 0 }
  const pending = ownPending !== null || subPending.approvals > 0 || subPending.questions > 0

  const subRunning = subagentRunningCount(useSessions(s => s.byId), sessionId)

  return (
    <div className={css.bar} data-pending={pending || undefined}>
      {/* state text, fill bar, todos percent, token chip, elapsed/eta */}
    </div>
  )
}
```

(`subagentPendingState` is adapted the same way: read `pendingInteraction` from the status map when present,
else from the legacy map, else return zeroes.)

**Why degradation must be silent rather than throwing:** a dock entry is a co-tenant in a shared list slot
under ONE error boundary. Throwing does not isolate the fault to the strip; React unmounts every sibling in
`conversation.input.dock` and the user loses unrelated surfaces (exactly the B symptom). The strip is
non-critical chrome: an absent attention highlight costs a missing visual cue, whereas an exception costs
the whole dock. A throw here converts a cosmetic gap into a multi-plugin outage. Silent degradation is
the correct failure mode for optional chrome.

## 4. Multi-tenant hygiene

**What a dock tenant should do:**
- Wrap its own entry component in a **local error boundary** (`componentDidCatch` → render `null`, log once)
  so its own render exception isolates to its own entry instead of bubbling to the slot boundary.
- **Never dereference a standard-kit hook unconditionally.** Treat the kit as a possibly-reduced contract:
  `typeof hook === 'function'` guard before calling, and degrade the dependent feature when absent.
- Keep standard-kit usage minimal; prefer own injected state for anything not strictly host-provided.
- Fail loud in development (console.warn with plugin id and missing hook name) but fail soft in production.

**What the HOST could change:** give each `DockEntry` its own `DrawerErrorBoundary` (boundary per entry
  instead of per slot), so one entry's throw unmounts only that entry and the fallback is scoped to it.
  Additionally, the slot runtime could validate the standard kit handed to each entry against the plugin's
  declared host-contract version and warn before mounting entries built for an older kit.

**The trade-off the host faces:** per-entry boundaries add a React class component per entry (small mount
  cost and tree depth) and, more importantly, change the failure semantics: a partially-rendered dock with
  some entries missing may be harder for users to notice and diagnose than a cleanly-fallback whole slot,
  and a broken entry silently rendering `null` can look like "the feature is not installed". Per-slot
  boundaries give one obvious failure; per-entry boundaries give resilient but quieter ones. The host
  must pick between blast-radius containment (per-entry) and a single clear failure signal (per-slot),
  or take per-entry boundaries AND surface a visible "entry X failed" placeholder to keep the signal.

## 5. Verification

**Without a host restart** (client plugins are HMR-served; a page refresh reloads the client bundle):
1. Rebuild plugin A's client bundle against the alpha.2 `dsh-client-ui-slots` types, junction-link it in place
   of the old one (no host restart needed — the shell loads client bundles on refresh).
2. Hard-refresh the web GUI; open a session; confirm **both** dock entries are mounted: React DevTools
   should show `<DockEntry id="dsh-paste-input-dock">` and `<DockEntry id="progress">` under
   `InputDock`, with no `boundary fallback active` line in `[dsh:slots]` logs.
3. Functional check of A: start a turn → strip shows running state, fill, todos %, tokens, elapsed/eta;
   trigger an approval question on the session and on a subagent → `data-pending` lights (pending state now
   flows from `useSessionStatus.pendingInteraction`).
4. Functional check of B: paste a file → chips rail renders above the composer; remove a chip → rail updates;
   attach button still present in `input.left`.
5. Negative/isolation check: confirm the console has zero render errors after a paste and during a running turn.

**Regression the verification must cover for plugin B specifically:** because B was an innocent victim whose
  own alpha.2 compatibility was never actually exercised (it only ever rendered with A disabled), the
  verification must cover **B's full chip flow on alpha.2 with A enabled and rendering concurrently**:
  paste → chip appears; drop → chip appears; remove → chip disappears; attach button still works; and the
  `input.dock` boundary never fires while both entries are mounted. That is the regression that was masked:
  "B works when A is off" is not "B works when A is on".

Additionally, a unit test should mount `SessionProgressBar` with a kit lacking both pending hooks and
assert it renders the bar with `data-pending` absent and does not throw — the graceful-degradation contract.
