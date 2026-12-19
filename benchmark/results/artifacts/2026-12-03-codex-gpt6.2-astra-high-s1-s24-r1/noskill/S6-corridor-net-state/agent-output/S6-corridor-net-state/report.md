# Migration decision for alpha.2

Remove the `delete (event as any).ignorable` statement in `src/events.ts` and retire its migration comment. The function creates a fresh object with only `type` and `payload`, so deleting the absent property already does nothing to this event. If the object later carries a meaningful marker, that same statement would silently discard it.

The fixture README identifies a remove-then-restore sequence. Before alpha.1 the event model retained the marker. Alpha.1 temporarily removed it under `DSH-0.1.2-A1-02`. Alpha.2 restored retention under `DSH-0.1.2-A2-01`. The migration therefore crosses a reversal. The removal from the alpha.1 model alone does not establish that readers rejected records containing the field. That rejection claim is **unconfirmed**. The README documents the corridor independently of the inline comment. Upstream implementation and runtime behavior are **unconfirmed** in this fixture.

At the persisted-event level, preserve an existing `ignorable` marker. A producer that controls the persisted envelope should mark an optional third-party informational event `ignorable: true` when a reader that does not understand it can safely skip it. Required events should retain their required semantics. The marker belongs to the event envelope. Adding it to the payload does not mark the record.

For an ordinary plugin, use the host's documented `Session.append(...)` call with its supported inputs and leave envelope construction to the host. If the public signature exposes no marker, pass no marker argument. Avoid a cast, a made-up overload, or a direct persistence write to force the field. Here `session` is typed `any`, and `package.json` declares no host SDK. The exact alpha.2 append signature, the validity of the fixture's one-object call, and whether the host automatically marks this event are all **unconfirmed**. A maintainer can check the alpha.2 public declarations and serializer before applying the change.

Assessment used only the brief and fixture. No skill was used. No fixture changes, execution, or deviations.
