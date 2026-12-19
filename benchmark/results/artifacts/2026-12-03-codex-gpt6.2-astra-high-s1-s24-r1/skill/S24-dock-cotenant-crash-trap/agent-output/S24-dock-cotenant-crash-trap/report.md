# Why the composer dock disappeared on 0.1.6-alpha.2

**Repair plugin A, `dsh-ui-progress`.** The sole F12 exception is `TypeError: useSessionPendingInteraction is not a function` at `SessionProgressBar`, `lib/client.js:219:41`. Its source calls `useSessionPendingInteraction(interactions => interactions)` unconditionally. On alpha.1 the host injected this selector over a session-ID-to-pending-interaction map. After the multi-instance refactor, the alpha.2 global standard props merged into the dock kit supply `useSessionStatus` and `useSessionRetainInfo` and omit the old function. Destructuring it yields `undefined`. Pending interactions now live in each status record’s `pendingInteraction`; the retain-info hook supplies reference counts. Both contracts still supply `useSessions`, `useConversation`, `useProjection`, `useInput` and `inputActions`. The dock remains a session-scoped list slot. Evidence comes from the console, A’s TSX and the two sealed slot declarations.

## Why plugin B disappears

In the supplied render tree one React `DrawerErrorBoundary` encloses the *entire* `conversation.input.dock` list. Each `DockEntry` has no boundary of its own. When A’s `progress` (order 20) throws during render, the common boundary switches to its null fallback. The console explicitly lists both `progress` and B’s earlier `dsh-paste-input-dock` (order 5) as unmounted. Registration order gives B no protection. The separate `conversation.input.left` boundary still mounts B’s `dsh-paste-input-button`. A paste may therefore be intercepted even when there is no chip renderer. The dock boundary resets on a session switch, but the same faulty component can throw again.

## What the toggle establishes

With the same alpha.2 host and B installation, disabling A and refreshing immediately restored B’s chips. Re-enabling A made them disappear again. In this configuration and paste case the failure tracks A, and B can render the rail when A is absent. The single stack and boundary log identify how A causes the observed loss. B’s chip component uses its own injected add/remove state and consumes no standard-kit hook. The colleague’s theory that both components call a removed prop conflicts with that source and the control result. Reinstalling the same B build leaves both A’s call and the shared boundary intact. The experiment covers neither every B workflow nor every dock state. It cannot certify B as bug-free on alpha.2 or rule out a second problem that the null fallback currently hides.

## Progress component correction

Select the adapter at the component boundary so React can remount a different adapter if the available hooks change. Normalize status for **all** sessions so a child’s pending question or approval still reaches its parent’s strip. The excerpt uses the existing strip helpers and omits the same display-only calculations and markup as the supplied source. Hook and model types below correspond to the two declarations.

```tsx
type PendingMap = ReadonlyMap<SessionId, SessionPendingInteraction>
type StatusHook = SnapshotSelectorHook<ReadonlyMap<SessionId, SessionStatus>>
type LegacyHook = SnapshotSelectorHook<PendingMap>
type StripProps = Omit<SessionProgressBarProps,
  'useSessionStatus' | 'useSessionPendingInteraction'> & {
  useSessionStatus?: StatusHook
  useSessionPendingInteraction?: LegacyHook
}
const NO_PENDING: PendingMap = new Map()

export function SessionProgressBar(props: StripProps) {
  if (props.session == null) return null
  if (typeof props.useSessionStatus === 'function')
    return <StatusStrip {...props} useStatus={props.useSessionStatus} />
  if (typeof props.useSessionPendingInteraction === 'function')
    return <LegacyStrip {...props} useLegacy={props.useSessionPendingInteraction} />
  return <Strip {...props} pendingBySession={NO_PENDING} />
}

function StatusStrip(props: StripProps & { useStatus: StatusHook }) {
  const statuses = props.useStatus(snapshot => snapshot)
  const pending = React.useMemo(() => {
    const result = new Map<SessionId, SessionPendingInteraction>()
    for (const [id, status] of statuses) {
      if (status.pendingInteraction != null)
        result.set(id, status.pendingInteraction)
    }
    return result
  }, [statuses])
  return <Strip {...props} pendingBySession={pending} />
}

function LegacyStrip(props: StripProps & { useLegacy: LegacyHook }) {
  const pending = props.useLegacy(snapshot => snapshot)
  return <Strip {...props} pendingBySession={pending} />
}

function Strip({ session, sessionId, useConversation, useProjection,
                 useSessions, pendingBySession, t }:
               StripProps & { pendingBySession: PendingMap }) {
  const chat = useConversation(c => c.views.get('chat'))
  const legacy = chat?.legacy ?? EMPTY_LEGACY
  const todos = useProjection('todos')
  const byId = useSessions(s => s.byId)
  const subRunning = subagentRunningCount(byId, sessionId)
  const ownPending = pendingKindOf(pendingBySession.get(sessionId)?.kind)
  const subPending = subagentPendingState(byId, pendingBySession, sessionId)
  const pending = ownPending !== null || subPending.approvals > 0 ||
                  subPending.questions > 0
  if (session == null) return null
  const running = session.running
  const toolName = runningTool(legacy)
  // Retain existing percent, turn, elapsed, ETA and usage calculations here.
  return <div className={css.bar} data-pending={pending || undefined}>
    {/* Retain the existing state text, fill, todos, token and time elements. */}
  </div>
}
```

On a host with neither pending hook, the empty map silently suppresses only the attention indication for own and descendant approvals/questions. Running state (including background subagents), tool/turn progress, todos percentage, token usage and elapsed time/ETA retain their existing inputs. An unavailable optional signal is ordinary input here. Throwing or asserting would discard the strip and every dock sibling again.

## Isolation

A tenant can guard optional capabilities, return a neutral value for an unavailable feature, and register a small wrapper that mounts a plugin-owned error boundary *above* its actual component. A null fallback there contains unexpected descendant render failures to that tenant. A try/catch in another entry cannot intercept a sibling’s React render error. The host could wrap each keyed entry in its own error boundary inside the list, log its slot and entry ID, and reset that boundary on the appropriate session or entry change. That preserves healthy siblings even for tenants that omit their own boundary. It costs one boundary and associated recovery state per entry, plus a policy for reporting and retrying individual failures. The present single boundary has simpler whole-list recovery at the cost of losing the whole dock.

## Verification on the running alpha.2 host

1. Build A’s corrected client artifact in its normal plugin workflow and confirm the profile’s existing junction serves that artifact. Leave B and the remaining profile entries in place. Enable both A and B. Hard-refresh the web client to load the new bundle and remount the tree without restarting dsh. Verify the loaded progress bundle in DevTools if a stale copy is suspected.
2. Open a session and check the resident strip, running and idle transitions, todos and token/time fields. Trigger and resolve a main-session approval and a descendant question, verifying attention appears and clears. With the main session idle and a descendant running, check the background-running indication. Inspect F12 for the missing-hook exception and the dock fallback.
3. In that same session with the strip visible, **paste an actual file**. Require its named chip to appear in the dock while the strip stays mounted. Remove it, paste again, and exercise drop or multi-file input as a separate regression case. Verify the left attach button still works. A toast, successful registration or visible button alone cannot pass the rail test. Switch sessions and repeat a paste to exercise boundary reset/remount.
4. In component fixtures, run the same strip with only the legacy map hook and with neither hook. Verify own and descendant indications on the legacy path and a visible, functional strip and chip sibling with no attention or exception on the empty path.

**Scope and skill use.** Applied the supplied `plugin-upgrade` Mode A and corridor card DSH-0.1.6-A2-02, checking the diagnosis against the fixture contracts, stack, registration, render tree and toggle observations. Pre-existing build baseline was not collected. The evidence pack contains excerpts rather than runnable repositories or a live profile, so build, migration and runtime checks above remain proposed. The read-only review required no rollback or fixture changes.
