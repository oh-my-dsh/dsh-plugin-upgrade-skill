# S13 · Peer Range vs Runtime Reality — Report

## 1. The exact runtime incompatibility

**Removed API:** `Session.events` — the eagerly materialized events array on the dsh session object.

**When removed:** dsh `0.1.2-alpha.4`. The fixture's changelog (`fixture/dsh-changelog-excerpt.md`, section "Other Changes") states:

> **Replace `Session.events` with on-demand read APIs**: `seq`, `eventAt()`, and `snapshotEvents()` - the eagerly materialized events array is removed to reduce memory overhead in long sessions. Developers should pay attention to compatibility. (@kermanx)

**What replaced it:** the on-demand read APIs `seq`, `eventAt()`, and `snapshotEvents()`. A reader that previously did `session.events` should use `snapshotEvents()` for a point-in-time list, `eventAt(seq)` for a single event, and `session.seq` for the latest sequence number.

**Where it crashes:** the plugin reads `liveAgent.session.events` (`plugin-source-excerpt.js` line 734, and 42 other references such as lines 657, 2685, 3004, 6685). On alpha.4/5 that property is `undefined`, so `replayEvents(agent.session.events)` passes `undefined` into `prepareReplayEvents`, which iterates it and throws `TypeError: events is not iterable` (`channel.js:623` via `channel.js:6127` → `createChannel` → `plugin.js:425` `apply`). Because the read happens inside the plugin's `apply` during loader entry, the whole plugin tree fails to load.

**Why the version numbers line up:** the plugin was written against `0.1.2-alpha.2`, where `Session.events` existed. The removal landed in alpha.4; the user's dsh is alpha.5. Neither the plugin nor its peer range changed in between.

## 2. Why npm install passed silently

The plugin's peerDependencies declare `^0.1.2-alpha.2` for every `@deepseek-ai/dsh-*` package. Under semver, for a `0.x` version, `^0.1.2-alpha.2` means `>=0.1.2-alpha.2 <0.2.0-0`. `0.1.2-alpha.5` is greater than `0.1.2-alpha.2` (same major.minor.patch, prerelease identifier 5 > 2), so the range is satisfied and npm emits no warning.

A **peer range guarantees** exactly one thing: that the *version string* of the package present in the dependency graph falls inside the semver interval the author wrote. It is a static comparison of package metadata — name and version — performed by npm's resolver. It does not load, parse, or execute any code from either package.

A **peer range does NOT guarantee**:

- that the host package still exports the symbols the plugin imports;
- that an exported symbol still has the same type, signature, or return value;
- that a property that existed in alpha.2 still exists in alpha.4/5;
- that the plugin was ever tested against the newer version (the author picked the range, not the host);
- that the host project considers prerelease bumps to be compatible — in a `0.x` line, and especially within an alpha stream, every release can remove APIs.

Semver only promises that *breaking* changes bump the leftmost non-zero version component. For `0.1.x`, that is the minor (`0.2.0`). A change from `0.1.2-alpha.2` → `0.1.2-alpha.4` is allowed by semver to break anything, and still falls inside `^0.1.2-alpha.2`. The plugin author used a range that permits *every* alpha and beta of the 0.1 line, which is far wider than the single build they tested against.

There is also a second, subtler point: for prerelease versions, semver's `^` operator includes other prereleases only when they share the same `[major, minor, patch]` tuple. `0.1.2-alpha.5` does share the tuple, so it is included; `0.1.3-alpha.0` would *not* be. So the range "works" for alpha.5 by accident of the version numbering, not by design.

## 3. The fundamental principle

| | Peer-range satisfaction | Runtime compatibility |
|---|---|---|
| **What is checked** | Package name + version string against a semver interval | Actual exported names, property access, method signatures, call/return behavior, event/log format at execution time |
| **Where it is checked** | npm's dependency resolver, at install time, from `package.json` metadata | Inside Node, when the plugin's `apply` runs against the real host objects |
| **Kind of check** | Static, declarative, metadata-level | Behavioral, code-level |
| **Who asserts it** | The plugin author, by writing a range | Nobody — until something executes |
| **What it proves** | "This version number is in the interval I allowed" | "This code calls APIs that exist and behave as expected" |

Categories of breakage that pass peer-range validation but crash at runtime:

1. **Removed or renamed API members.** The host deletes a property, method, or export (here `Session.events`). The import or property access yields `undefined`, and the first use throws `TypeError`. (This case.)
2. **Changed call signature / return type.** A method still exists but now takes different arguments or returns a different type (e.g. a function that returned an array now returns an async iterator; a callback now expects `next()`; a string id is now a branded type or a structured object). No property is missing, so nothing throws until the value is used as the old type.
3. **Changed data/event format.** The host renames event types, adds required envelope fields, or bumps a durable log schema (`SESSION_FORMAT_VERSION`). A plugin that pattern-matches on the old discriminant silently does nothing or hits `assertNever`, and a plugin reading an old log is refused.
4. **Changed lifecycle/extension contract.** A Service Definition moves, a registration now must go through `ctx.effect()`, or a waterfall listener must call `next()`. The plugin registers something that is never invoked, or short-circuits a chain.
5. **Changed module format / resolution.** The host package switches from CJS to ESM-only, or a subpath export is dropped. `import` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED` at load time even though the version range matches.

## 4. What the plugin author should have done

**To catch this before publishing:**

- **Test against the actual target version, not the floor of the range.** Run the plugin's integration test (load the plugin tree, start a session, replay events) against every dsh release the peer range admits, or at minimum against the *latest* one. A CI matrix that installs `@deepseek-ai/dsh-session@latest` inside the range and boots the plugin would have caught `events is not iterable` the day alpha.4 shipped.
- **Pin the range to what was actually tested.** For a `0.x` alpha host, a range like `^0.1.2-alpha.2` claims compatibility with an unbounded future. If only alpha.2 was tested, the honest peer range is a tilde/exact prerelease range (`~0.1.2-alpha.2` or `0.1.2-alpha.2`) widened only after the test matrix passes on the new version.
- **Type-check against the host's published types.** If `@deepseek-ai/dsh-session@0.1.2-alpha.5` ships types where `events` is gone, `tsc` against that version flags all 42 references at compile time. A `pnpm dedupe` + `tsc --noEmit` step against the host's real package would have failed on alpha.4.
- **Subscribe to host changelogs.** The alpha.4 note says "Developers should pay attention to compatibility." Treat any dsh minor/alpha bump as a potential break and re-run the matrix.

**What should be encoded in metadata vs. guarded at runtime:**

- **Peer range / `engines`** should encode the *version interval the plugin has been tested on*, and nothing more. It is a filter that stops npm from installing a plugin against a host the author never verified. For a host that is pre-stable (`0.x`), the range should be narrow (exact or tilde) and widened deliberately. `engines` can additionally encode the Node version the plugin needs, but it cannot express API presence.
- **Runtime feature detection** should guard every API whose existence the author is not certain of across the admitted range. A guard is a cheap check at `apply` time that degrades gracefully or fails with a clear message instead of a `TypeError` deep in a stack:

  ```js
  const session = liveAgent.session;
  let events;
  if (typeof session.snapshotEvents === 'function') {
      events = session.snapshotEvents();           // dsh >= 0.1.2-alpha.4
  } else if (Array.isArray(session.events)) {
      events = session.events;                    // dsh <= 0.1.2-alpha.3
  } else {
      throw new Error(
          `dsh-tui: unsupported dsh session API (seq=${session.seq}). ` +
          `Supported: 0.1.2-alpha.2 (Session.events) or 0.1.2-alpha.4+ (snapshotEvents()).`
      );
  }
  replayEvents(events);
  ```

  Feature detection is the *only* mechanism that can express "either the old or the new API", because semver ranges cannot express disjunctions across a removal boundary.
- **Use `engines` for runtime version (Node), peer ranges for host version interval, and code for API presence.** Do not conflate the three.

## 5. What the user can do RIGHT NOW before installing

**Concrete pre-install check: read the host's changelog between the plugin's declared floor and the installed version, and grep the plugin for the symbols it touched.**

Step by step, using only the fixture's evidence:

1. Get the plugin's declared peer floor and the installed host version:
   ```
   npm view @deepseek-harness-tui/dsh-tui peerDependencies
   dsh --version
   ```
   → floor `0.1.2-alpha.2`, host `0.1.2-alpha.5`.
2. Read the host changelog for every release in `(alpha.2, alpha.5]`. Look for phrases like "Replace", "Remove", "rename", "pay attention to compatibility", "bump SESSION_FORMAT_VERSION". For dsh, alpha.4 says `Session.events` is replaced.
3. Grep the plugin's published source for each removed symbol before installing:
   ```
   npm pack @deepseek-harness-tui/dsh-tui --dry-run   # or npm view ... dist.tarball, then fetch
   npm view @deepseek-harness-tui/dsh-tui@0.1.0-beta.4   # confirm the version is the one you want
   # after download, without installing into the global prefix:
   tar -xzf dsh-tui-*.tgz && grep -rn "\.events\b" package/ | head
   ```
   → 42 references to `session.events` → the plugin relies on the removed API.
4. Alternatively, a one-shot install into a throwaway prefix and a type/load check, without touching the global dsh:
   ```
   npm install --prefix /tmp/tui-check @deepseek-harness-tui/dsh-tui@0.1.0-beta.4
   node -e "import('/tmp/tui-check/node_modules/@deepseek-harness-tui/dsh-tui').then(()=>console.log('loads')).catch(e=>{console.error(e.message);process.exit(1)})"
   ```
   A `TypeError` here reproduces the crash before any global install.

5. For dsh specifically, the plugin manager's own pre-flight (`list_bundles` / `list_version_exemptions`) will refuse to enable a bundle whose `engines.dsh` does not match the running version. A plugin with a *narrow* peer range that excludes the running dsh would be blocked here; this plugin's wide range is precisely why it slips through. So as a habit: **prefer plugins whose peer range is narrow enough that the host's version gate can do its job, and treat any plugin that admits the entire `0.1.x` alpha stream as unverified.**

## Summary

A peer range is a version-string filter. It says "this number is in my interval"; it cannot say "this code calls things that exist". `Session.events` was removed in dsh `0.1.2-alpha.4` and replaced by `seq`, `eventAt()`, `snapshotEvents()`. `0.1.2-alpha.5` satisfies `^0.1.2-alpha.2` by semver ordering while lacking the property, so npm is silent and the plugin throws `TypeError: events is not iterable` at startup. The fix belongs to the plugin author (test against the admitted range, narrow the range to what is tested, feature-detect at the removal boundary); the user's defense is to read the changelog between floor and installed version and grep the plugin tarball for the removed symbols before installing.
