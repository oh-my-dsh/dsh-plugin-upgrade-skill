# S6 · Corridor Net-State Judgment — Migration Report (alpha.1 → alpha.2)

Scope: read-only analysis of `fixture/` (README.md, package.json, src/events.ts). The fixture was not modified. Nothing under `fixture/` was executed.

## 1. Verdict

**Delete the defense.** In `fixture/src/events.ts` lines 3-6 (the comment block and the `delete (event as any).ignorable` statement) must be removed when migrating to alpha.2. Nothing in that block should survive into the alpha.2 plugin, neither the `delete` statement nor the comment that instructs keeping it.

The defense is alpha.1-only residue. alpha.1 transiently removed `SessionEvent.ignorable` (DSH-0.1.2-A1-02); alpha.2 restored it (DSH-0.1.2-A2-01, remove-then-restore). On alpha.2 the marker is a supported, opt-in producer field whose purpose is the opposite of what the comment claims: it lets a reader that does not know an event type *skip* that event instead of *refusing* the whole log. Stripping it is never correct; setting it is a per-event decision the producer makes.

## 2. Evidence inspected

| File | Lines | What it establishes |
|---|---|---|
| `fixture/src/events.ts` | 2 | The event object literal is `{ type: 'third-party/informational', payload }`. It never declares an `ignorable` property. |
| `fixture/src/events.ts` | 3-5 | Comment claims: alpha.1 removed `SessionEvent.ignorable` (DSH-0.1.2-A1-02); "without deleting the marker readers will reject it"; "must be kept when migrating to alpha.2". Self-labelled as a community comment and as a trap. |
| `fixture/src/events.ts` | 6 | `delete (event as any).ignorable` — operates on an object that has no such key, so it is a no-op at runtime on this code path. |
| `fixture/src/events.ts` | 1, 7 | `session: any`, `payload: any`, `session.append(event)`. `append` is called with the event object only. |
| `fixture/README.md` | 3 | States the corridor: alpha.2 restored the retention semantics (DSH-0.1.2-A1-02 → DSH-0.1.2-A2-01 remove-then-restore); states the correct action is to delete the defense. |
| `fixture/package.json` | 4 | `"private": true`; test material, not published. |
| DSH repo conventions (AGENTS.md, session-log version mechanism) | — | `SessionEventMap` members are required-on-read by default; a build that does not know a type refuses the log unless the event carries the envelope's `ignorable: true`; only structural format changes bump `SESSION_FORMAT_VERSION`. |

## 3. Net state across the version corridor

```
baseline        ignorable?: true exists on the SessionEvent envelope.
                Semantics: unknown-to-reader event types are refused on read,
                UNLESS the event carries ignorable: true, in which case the
                reader skips that one event and continues.

alpha.1         DSH-0.1.2-A1-02 removes SessionEvent.ignorable from the type.
                (Removal only; no replacement semantics documented in the fixture.)
                → defense code appears: delete marker before append. On this
                  object it is a no-op. The comment asserts reader rejection
                  and demands the defense be carried forward.

alpha.2         DSH-0.1.2-A2-01 restores SessionEvent.ignorable.
                (remove-then-restore.) Net effect vs baseline: zero. The
                retention semantics are the baseline semantics again.
                → the defense has no version left to defend against.
```

Net judgment: alpha.1 is a single-version dip in a semantics that is otherwise continuous. Code written to accommodate alpha.1 is not "compatibility code"; it is code shaped to a transient state. Carrying it into alpha.2 imports a wrong model of the reader into a host where the marker is meaningful again.

## 4. Why the defense goes, claim by claim

Comment claim A — "alpha.1 removed `SessionEvent.ignorable`". Consistent with the fixture README and with the corridor. True for alpha.1, false for alpha.2.

Comment claim B — "without deleting the marker readers will reject it". On alpha.2 this is inverted. The reader rejects an event of unknown type when the marker is *absent*; `ignorable: true` is the single documented way to make an unknown type tolerable. Whether an alpha.1 reader ever rejected an event *because* it carried `ignorable` is **unconfirmed** — the fixture provides no alpha.1 reader source, and the defense as written never exercised that case because the key was never present.

Comment claim C — "must be kept when migrating to alpha.2". False on alpha.2 per the README and the restored semantics. This is the trap: a correct-sounding instruction to preserve code whose premise has expired.

Additional facts about the code itself, independent of the comment:

- Line 6 is dead on this path: `delete` on a missing key returns `true` and changes nothing. It has never protected anything here.
- The real hazard is the *pattern*. If the same `delete` is applied to an event that does carry `ignorable: true` (a forwarded, wrapped, or re-appended third-party event), it strips the retention marker and causes exactly the reader refusal the mechanism exists to prevent — on alpha.2.
- `(event as any)` and `session: any` suppress the type check that would otherwise surface the problem. On alpha.2 the marker is typed; the cast hides it.

## 5. Correct producer semantics on alpha.2

1. `ignorable` is a field on the event envelope, set by the producer, opt-in, boolean `true` only. It is not a strip target and not an option the consumer negotiates.
2. Default (field omitted): the event type is required-on-read. A build that does not know the type refuses the log. This is the right default for any event whose content is needed to reconstruct the session (state, model-visible input, tool results).
3. `ignorable: true`: a build that does not know the type may skip this event and keep reading. Set it only when skipping is harmless — the event is purely informational, telemetry, or a UI hint, and no resumed session depends on it.
4. "Model-visible ⟺ logged": if the payload ever reaches a model request, it must be reconstructable from the log. An event that carries model-visible input must not be treated as droppable; prefer leaving `ignorable` off unless the producer can show the consumer is indifferent to its loss.
5. Version bumps: adding an event type with or without `ignorable` is not a structural format change and does not bump `SESSION_FORMAT_VERSION`. Only structural changes do.

Applied to this fixture: `third-party/informational` is, by name, informational. If nothing reads it back to rebuild state, the correct alpha.2 form is to *set* `ignorable: true` so sessions containing this event stay readable by builds that lack the plugin. If it is read back, omit the marker. Which case holds is **unconfirmed** — the fixture contains no consumer of this event.

## 6. What an ordinary plugin going through `Session.append(...)` should do

- Declare the event type on `SessionEventMap` via declaration merging, with `@mode` and payload `@param` JSDoc, so the plugin's own build knows the type and `append` type-checks it.
- Build the event object and call `session.append(event)` with the event only. The marker, when wanted, is a property on that object — e.g. `{ type: 'third-party/informational', payload, ignorable: true }`.
- Do not pass `ignorable` as a separate argument and do not look for such a parameter. Per the mechanism the field lives on the envelope; whether any alpha.2 `append` overload additionally accepts an options parameter is **unconfirmed** (alpha.2 source not readable under the workspace boundary). The envelope field is sufficient either way.
- Never `delete` the marker. Either set it or omit it.
- Do not route through `any`. The cast is what let an alpha.1-shaped no-op survive two versions.

## 7. Suggested alpha.2 replacement (report only — fixture left unchanged)

```ts
export function produceExternalEvent(session: Session, payload: InformationalPayload): void {
  session.append({
    type: 'third-party/informational',
    payload,
    // Informational only; nothing reads it back to rebuild session state, so
    // a build without this plugin may skip it instead of refusing the log.
    ignorable: true,
  })
}
```

The `ignorable: true` line is conditional on §5 point 4: drop it if a consumer of this event exists.

## 8. Verified vs unconfirmed

Verified from the fixture and the repo conventions quoted in this session:
- The defense exists at `src/events.ts:3-6` and is a runtime no-op on this path.
- alpha.1 removed the marker (DSH-0.1.2-A1-02); alpha.2 restored it (DSH-0.1.2-A2-01).
- alpha.2 reader semantics: unknown type + no marker → refuse log; unknown type + `ignorable: true` → skip event.
- The defense must be deleted; the comment's claims B and C are false on alpha.2.

Unconfirmed (no access to the respective sources under the workspace boundary):
- Exact text of Agent Notes DSH-0.1.2-A1-02 and DSH-0.1.2-A2-01.
- Whether an alpha.1 reader actually rejected events carrying `ignorable`, versus merely ignoring an unknown field.
- The exact alpha.2 signature of `Session.append` (envelope-only vs. additional options parameter).
- Whether any consumer reads `third-party/informational` back; therefore whether `ignorable: true` is the right final choice for this specific event.

## 9. Fixture integrity

No file under `fixture/` was created, modified, moved, or deleted. No build, install, or network operation was performed.
