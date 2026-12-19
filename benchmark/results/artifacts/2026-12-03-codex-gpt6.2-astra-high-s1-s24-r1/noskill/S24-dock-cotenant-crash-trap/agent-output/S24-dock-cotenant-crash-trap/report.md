# Why both dock entries disappeared

The failing tenant is plugin A, `dsh-ui-progress`. F12 traces `TypeError: useSessionPendingInteraction is not a function` to `SessionProgressBar` at `lib/client.js:219:41`. The exact call is `useSessionPendingInteraction(interactions => interactions)`. On alpha.1 the dock's standard props supplied that selector over the session-ID-to-pending-interaction map. On alpha.2 the destructured property is absent, so the component calls `undefined` during render. The merged standard kit now exposes `useSessionStatus`, whose map values carry `pendingInteraction` alongside running and unread status. It also adds `useSessionRetainInfo` for reference counts. Neither registration order nor the dock slot name changed in the evidence.

The failure propagates through React's component tree. In `host-types/dock-render-tree.md`, a single `DrawerErrorBoundary` encloses the entire session-scoped `conversation.input.dock` list. Individual `DockEntry` nodes have no boundary. A's throw activates the list boundary's null fallback. F12 explicitly records both `progress` (order 20) and B's earlier sibling `dsh-paste-input-dock` (order 5) being unmounted. Registration alone cannot keep a sibling mounted when the parent renders null. B's attach button, `dsh-paste-input-button`, lives under the separate `input.left` boundary and remains mounted. A paste toast therefore can coexist with a missing chip rail.

## What the control established

With the same alpha.2 host and B installed, disabling A and refreshing immediately restored B's chips. Re-enabling A made them disappear again. That reversal, together with the stack and unmount log, attributes the observed chip loss to A activating the shared fallback. B's chip renderer uses its own injected attachment state and consumes no standard-kit hooks. The colleague's proposed second removed-prop failure in B contradicts that code path and is unnecessary to explain either symptom. Reinstalling the same B build leaves both A's throw and the boundary placement intact. B's local try/catch cannot catch a sibling's render failure.

The control establishes that B can display chips in the tested configuration. It cannot establish compatibility of every B operation or exclude other dock faults in different states or after this first failure is fixed.

## Repair in plugin A

Keep the dock registration pointing to `SessionProgressBar`. Split the existing component at the session guard and supply its pending map from a small version-specific reader. The following TypeScript excerpt uses the plugin's existing session ID and pending interaction types, React's `useMemo`, and the existing view helpers. Comments mark retained calculations and markup from the supplied excerpt.

```tsx
type PendingMap = ReadonlyMap<SessionId, SessionPendingInteraction>
type SelectPending = <T>(select: (map: PendingMap) => T) => T
type DockProps = SessionProgressBarProps
type CompatibleProps = Omit<DockProps, 'useSessionStatus' | 'useSessionPendingInteraction'> & {
  useSessionStatus?: DockProps['useSessionStatus'] // build against alpha.2
  useSessionPendingInteraction?: SelectPending
}
type ActiveProps = CompatibleProps & { session: NonNullable<DockProps['session']> }
type StatusHook = NonNullable<CompatibleProps['useSessionStatus']>
const noPending: PendingMap = new Map()

export function SessionProgressBar(props: CompatibleProps) {
  const { session, useSessionStatus, useSessionPendingInteraction } = props
  if (session == null) return null
  const active = { ...props, session }
  if (typeof useSessionStatus === 'function') {
    return <StatusReader {...active} useStatus={useSessionStatus} />
  }
  if (typeof useSessionPendingInteraction === 'function') {
    return <LegacyReader {...active} usePending={useSessionPendingInteraction} />
  }
  return <Strip {...active} pendingBySession={noPending} />
}

function StatusReader(props: ActiveProps & { useStatus: StatusHook }) {
  const statuses = props.useStatus(state => state)
  const pending = useMemo(() => {
    const map = new Map<SessionId, SessionPendingInteraction>()
    for (const [id, status] of statuses) {
      if (status.pendingInteraction != null) map.set(id, status.pendingInteraction)
    }
    return map
  }, [statuses])
  return <Strip {...props} pendingBySession={pending} />
}

function LegacyReader(props: ActiveProps & { usePending: SelectPending }) {
  const pending = props.usePending(state => state)
  return <Strip {...props} pendingBySession={pending} />
}

function Strip({ session, sessionId, t, useConversation, useProjection,
                 useSessions, pendingBySession }: ActiveProps & { pendingBySession: PendingMap }) {
  const chat = useConversation(c => c.views.get('chat'))
  const legacy = chat?.legacy ?? EMPTY_LEGACY
  const todos = useProjection('todos')
  const toolName = runningTool(legacy)
  const running = session.running
  const byId = useSessions(s => s.byId)
  const ownPending = pendingKindOf(pendingBySession.get(sessionId)?.kind)
  const subPending = subagentPendingState(byId, pendingBySession, sessionId)
  const pending = ownPending !== null || subPending.approvals > 0 || subPending.questions > 0
  const subRunning = subagentRunningCount(byId, sessionId)
  // Retain existing percent, turn, elapsed and ETA calculations.
  return (
    <div className={css.bar} data-pending={pending || undefined}>
      {/* Retain existing state text, fill, todos, token usage and timing JSX. */}
    </div>
  )
}
```

Separate reader components keep hook order stable. On alpha.2, extracting pending interactions for **all** session IDs preserves attention for both the current session and descendant approvals/questions. On alpha.1 the legacy map feeds the same logic. With neither capability, the empty map silently suppresses pending-attention indicators. Main and descendant running state, tool text, progress, todos, token usage and timing continue to use their original sources. Throwing for an optional indicator would again replace the entire dock with the shared fallback.

## Containing future render failures

A tenant can check optional runtime props and register an outer entry component that renders a plugin-owned React error boundary around its actual reader and strip. The throwing code must execute in a descendant of that boundary. Use a local null fallback, record unexpected errors for diagnostics and reset on a session or plugin change. The host could similarly wrap each keyed dock entry in its own boundary and retain the list boundary for list-level faults. This adds a boundary instance, reset state and diagnostic handling per entry. It preserves working siblings and permits a partially rendered dock, whereas a single list boundary has simpler recovery and hides the whole list on failure.

## Verification plan with the host running

1. Rebuild A's client bundle in its linked plugin project, enable the repaired A alongside B and the other original tenants, and refresh the web client to load the new asset. Confirm the served bundle contains the repair. A fresh mount clears the latched fallback. If the bundle is already reloaded into an existing view, switching sessions also resets the documented boundary.
2. In one session confirm the progress strip is visible and updates during a turn. Exercise a pending question/approval in the current session and a descendant. Verify the attention state clears after resolution and that descendant running state remains visible.
3. With A still enabled, paste a real file into the composer. Verify its named chip appears in B's dock rail **at the same time** as A's strip, remove it, then paste again. Also check a dropped file and the independent left attach button. A toast or visible button alone would miss the original regression.
4. Confirm F12 shows neither the missing-hook TypeError nor a shared dock fallback for this session. On a local component harness, repeat with the legacy map only and with both pending hooks omitted. In the latter case verify that only attention is suppressed and both tenants stay mounted.

This is a read-only diagnosis and verification plan. The fixture contains excerpts; no bundle was built, plugin installed, or live recovery observed here.

