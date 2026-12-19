# Why dsh-tui beta.4 crashes on dsh alpha.5

**The TUI still expects an array that dsh removed in 0.1.2-alpha.4.** The release entry “Replace `Session.events` with on-demand read APIs” says dsh removed the eagerly materialized history to reduce long-session memory use. Use `session.seq` for the log length, `session.eventAt(seq)` for a single event, or `session.snapshotEvents()` for a full replay. [dsh-v0.1.2-alpha.4, Other Changes](../../fixture/dsh-changelog-excerpt.md)

On `0.1.2-alpha.5`, reading the missing property produces `undefined`. At `channel.js:6685`, `@deepseek-harness-tui/dsh-tui@0.1.0-beta.4` passes `agent.session.events` into `replayEvents`. The failure occurs downstream at `prepareReplayEvents` (`channel.js:623:25`) when it tries to iterate that value, raising `TypeError: events is not iterable` during activation. The excerpt also shows a direct read near line 734. [Plugin source](../../fixture/plugin-source-excerpt.js) · [Startup trace](../../fixture/crash-stack.txt)

## Why npm accepted the install

A peer declaration tells npm which versions of a named package the author claims to support. For these DSH peers, npm interprets `^0.1.2-alpha.2` as `>=0.1.2-alpha.2 <0.2.0-0` with npm's prerelease matching rules. Alpha.5 has the same 0.1.2 base tuple as the prerelease floor and sorts above alpha.2, so it qualifies. That is enough for the peer check. The install transcript records 77 packages added without a peer warning. [npm output and declared peers](../../fixture/npm-install-output.txt)

Runtime compatibility requires the plugin's actual operations to succeed on the target host. Peer resolution never exercises transcript replay or inspects a live Session. A removed or renamed property can yield an undefined value, as here. A method can also keep its name while changing its return shape, for example from an array to a Promise, causing a synchronous iterator to throw. Either failure can occur with every version constraint satisfied.

## What the author should change

- Before publishing, cold-start the packed plugin in CI with exact, coherent DSH peer versions. Include the oldest supported release, the alpha.3/alpha.4 boundary, and the user's alpha.5 target. Open a session with known history and assert the TUI actually replays those events. Typecheck against each target's Session declarations as an earlier signal.
- Declare only tested DSH versions in the peers. For example, if alpha.2 and alpha.3 both pass with the legacy implementation, use `0.1.2-alpha.2 || 0.1.2-alpha.3`. Use a host-version field such as `engines.dsh` wherever the host recognizes it. Version metadata expresses the support window. Runtime guards check the actual capability.
- For dual support, choose one replay adapter at startup. If `typeof session.snapshotEvents === 'function'`, take a fresh snapshot for each replay. Otherwise use the legacy array only if `Array.isArray(session.events)`. If neither is available, report the unsupported session API and supported host versions before attempting replay. Audit the other Session reads too, including indexed and last-event access.

## A pre-install check you can do now

Inspect the source of the exact plugin release and search its shipped JavaScript for legacy Session reads. In this evidence pack, run the following from the directory containing `fixture`.

```powershell
rg -n 'session\.events|liveSession\.events' fixture/plugin-source-excerpt.js
```

Compare hits to the breaking changes between the plugin's tested version and your installed host. Here the unguarded argument to `replayEvents` matches the alpha.4 removal directly, so skip this beta on alpha.5 until a fixed release demonstrates successful replay. A clean search alone would leave runtime compatibility unverified.

**Review scope.** Applied the supplied plugin-upgrade skill in read-only Mode A and checked its alpha.4 Session migration card, DSH-0.1.2-A4-03. The diagnosis uses the supplied installation record, source, stack and release notes. No independent runtime test, installation, migration or fixture edit was performed.
