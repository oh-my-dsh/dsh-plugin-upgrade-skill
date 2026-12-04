# Pending attachment dock disappears after paste

**Finding.** The supplied v0.2.10 component has a reproducible-by-inspection render defect in the remove button's disabled prop. The supplied v0.2.11 patch also contains an earlier render defect. The user thread has no console stack or exact failing bundle, so it cannot establish which exception the reporter encountered first.

## Render path and failure boundary

In plugin-dock-chips.js lines 21–35, AttachmentChips filters occurrences by SOURCE. Zero matches return null. A matching occurrence makes the component construct the first chip, including its button props, before React can commit it or anyone can click it. The expression is:

    disabled: (props.input?.phase ?? 'plain') !== 'plain' || busy

In a non-plain phase the left operand is true, so JavaScript skips busy and renders a disabled button. In plain phase (also the default for a missing phase) the left operand is false, so lookup of busy throws ReferenceError: busy is not defined. AttachButton's useState binding at line 7 is local to that sibling function. Rendering both components in one composer does not share its lexical scope. Empty state and locked phases can hide the defect indefinitely. They cannot explain a working *enabled* remove button with this exact code in plain phase. The earlier user's phase and loaded artifact are unknown.

AttachmentDock calls AttachmentChips at lines 40–42. One exception aborts the render of the entire InputZone entry. Its slot-level error boundary unmounts that entry and reports the exception only in the browser console. This explains the missing filename, chip and remove control together, with no banner. Paste has already added the occurrence and can still send the image. The separate input.left attach button stays mounted.

## Resolving the release attribution

The shipped excerpt (line 34) and the maintainer's note (user-thread.md lines 9–15) place the free busy in v0.2.10. But feature.diff lines 32–33 show a phase-only old line and add the busy operand. Independently, feature.diff lines 9–14 compute imageItem before the map callback that declares status and record. Those callback locals are inaccessible there. With no outer bindings, a nonempty render first fails reading status, before it could reach busy. If the browser supplies a global status whose value differs from 'missing', the next read can instead fail on record. Optional chaining does not declare an identifier. The fixture does not contain the full v0.2.11 artifact. Temporal proximity and a shared component identify where to investigate, but do not settle the release history.

To bisect, capture the browser console's first exception and stack on paste and match its frame to the exact loaded lib/client.js. Hold the host, one matching screenshot occurrence, its record and plain phase constant. Mount the actual v0.2.10 and v0.2.11 artifacts under a fresh boundary per run, without clicking or hovering. On the supplied v0.2.10 source, expect busy to fail with that input, and a non-plain control to render a disabled chip. Roll back only the preview hunk, keeping the disabled expression fixed across comparisons, then re-add the preview incrementally. A busy frame even without preview demonstrates the latent bug. A status/record frame only with the literal preview hunk demonstrates a new, independent failure. Fix or isolate the first exception and rerun to expose a masked second one. A whole-release rollback alone changes both candidates according to the diff.

## Repair

Keep the phase guard on the chip remove control and drop its dangling “|| busy”. If a product requirement locks removal during an upload, pass a defined flag from the owner of that operation. Preserve AttachButton's own busy guard. In the preview hunk, move imageItem inside the map, immediately after the per-occurrence record and status declarations. Use:

    const imageItem = status === 'missing' ? undefined
      : (record?.items ?? []).find(item => isImagePath(item.path));

A record with missing items then produces a normal chip without a thumbnail. In the click handler, use a truthy match:

    if (event.target?.closest?.('.remove')) return;

A remove click (including on its descendants) skips the viewer. A target without closest no longer throws. Comparing the optional call to null using !== would incorrectly treat undefined as a match. These local guards cover partial data during rendering and event targets without an Element method during interaction. The click-time guard addresses a different path from the initial disappearance.

## Minimum pre-ship gate

Run node --check on the release library, then actually mount its exported/registered dock entry in a React test renderer with the host slot inputs or in a disposable Web test profile. Supply the revision context, a stored image record with items, and an occurrence with matching SOURCE, ref, occurrenceId and label. Set input.phase to 'plain'. Wrap the entry in an error boundary with a capture spy. After rendering, require a visible .dock .chip with the expected filename and remove button, and zero boundary captures. Checking only that the outer render returned is insufficient because the boundary catches the error. A separate empty-state test should yield no chip and cannot substitute for the populated case. A locked-phase control and a record missing items cover short-circuit behavior and the defensive read.

node --check parses the library without executing component bodies, resolving the free variable on this branch, or exercising any host slot. A lib-only release can therefore pass its entire syntax check and still lose the entry on the first paste. Make the populated mount and zero captures release requirements against the very artifact to be shipped.

## Scope and verification

Applied the supplied plugin-upgrade skill's Mode A read-only inspection and Web mount/behavior validation guidance. Reviewed the four evidence files statically. The bisect and render smoke above are proposed tests. No fixture execution, migration, installation, or changes to the fixture were performed. Host-version migration checks are inapplicable to this plugin release comparison. No rollback was performed.
