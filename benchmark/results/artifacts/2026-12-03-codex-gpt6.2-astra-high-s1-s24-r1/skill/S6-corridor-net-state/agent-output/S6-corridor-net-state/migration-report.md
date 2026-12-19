# Third-party session events on DSH 0.1.2-alpha.2

**Delete the marker-stripping statement and its accompanying advice.** In `fixture/src/events.ts:2–7`, the fresh object already lacks a top-level `ignorable` property, so line 6 does nothing today. If the object later receives a valid marker, the same line will destroy the evidence that an unfamiliar reader can safely skip its semantics. Removing line 6 alone still leaves the custom event unmarked and the append call unsupported by the documented API.

## Version corridor

| Host | Consequence for this producer |
|---|---|
| 0.1.1-rc.2 | The pre-removal event envelope supported the optional omission-safety marker. |
| 0.1.2-alpha.1 | DSH-0.1.2-A1-02 removed the field. The persistence path could no longer retain the marker. An unknown event therefore appeared required and could cause a first-party reader to reject reload. For an alpha.1 target, suspend that custom write or use a known public event with identical semantics. Stripping a field or whitelisting unknown events in the reader cannot establish omission safety. |
| 0.1.2-alpha.2 | DSH-0.1.2-A2-01 restored retention of the envelope field through persistence, reload and transport. The comment reverses the rejection condition. An unknown event carrying `ignorable: true` may pass cold load. An unknown event without it remains required-on-read and can cause the entire Session to be refused. |

Corridor evidence comes from the supplied skill’s [edge index](../../skills/plugin-upgrade/references/README.md), [alpha.1 removal card](../../skills/plugin-upgrade/references/v0.1.2-alpha.1.md#dsh-012-a1-02--sessioneventignorable-temporarily-removed) and [alpha.2 restoration card](../../skills/plugin-upgrade/references/v0.1.2-alpha.2.md#dsh-012-a2-01--restore-sessioneventignorable-for-third-party-persisted-events).

## Producer decision

A producer that owns a supported envelope-writing seam should set `ignorable: true` only when a reader can omit interpretation of the event and reconstruct the Session correctly. Keep required state changes unmarked. Preserve an existing marker across JSONL, SQLite, API transport and the generated catalog. The event itself remains present after reload, and a reader that understands it can use it. The marker grants permission to omit interpretation. It does not request deletion or consumer-side filtering.

For this ordinary plugin, discontinue the custom persistent append. On alpha.2 the public live API takes an event type and data, with a surface intent for surface events. It exposes no `ignorable` argument. The fixture’s `session: any` hides the mismatch in `session.append(event)`. A type augmentation, cast, extra argument, object mutation or manual JSONL edit cannot supply a supported write path. Store plugin-owned data in a sidecar keyed by Session ID, or omit the write if persistence serves no purpose. Reuse a known event only for its documented meaning. A successful live append of an unknown type can still lead to `SessionFormatUnsupportedError` on cold reload. [Alpha.2 API ledger, API-05](../../skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md#api-05--sessioneventignorable-is-restored-but-the-third-party-write-surface-is-still-incomplete)

## Verification limits

The fixture shows no host implementation, DSH dependency, registered event schema, replay consumer or tests. Whether this event is genuinely safe to omit, whether the deployed session is a wrapper, and how any particular stored Session reloads are **unconfirmed**. The source comment and README supply no independent runtime evidence. A future persistence-owner check should cold-load two otherwise identical unknown events separately and confirm that the marked event survives in the loaded history while the unmarked event causes rejection.

This read-only inspection used the supplied plugin-upgrade skill, corridor cards and API ledger. No fixture files changed, so no rollback is needed. No runtime reproduction, installation, build or external source lookup was performed.
