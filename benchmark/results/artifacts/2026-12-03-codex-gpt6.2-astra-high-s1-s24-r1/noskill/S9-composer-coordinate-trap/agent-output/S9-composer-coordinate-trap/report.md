# DSH 0.1.2-alpha.3 attachment diagnosis

Both failures come from passing clipboard-text positions to verbs that edit detect text. In host-input-contract.ts, InputState.draft expands each reference into its clipboardText. Occurrence.offset and Occurrence.length index that expanded string. EditorProjection.detectText represents the same chip with one U+FFFC object replacement character. Ordinary text, including spaces, has the same UTF-16 width in both strings.

## Paste

In plugin-client.js, add passes [snapshot.draft.length, snapshot.draft.length) to insertReference. In host-input-facade.ts the verb first checks the phase and compares span.draftRev with this.rev. It then reads the following character from projection.detectText and calls $replaceDetectSpanWithNodes. A current revision authorizes an attempt, but the span still has to address that detect projection.

The first paste into the empty composer supplies [0,0), valid in both projections. The host inserts a chip and a separating space. In console-session.txt the chip occupies 28 units in the published draft. Including the space, clipboard EOF is 29 while detect EOF is 2. Paste two submits [29,29) to a two-unit detect document. Replacement fails, insertReference returns false, and add deletes the new provisional record and throws the reported toast. No second chip appears. Each retry with the first chip still present repeats the mismatch, even with a fresh revision. The same failure can occur on item two of a single multi-file paste. The toast alone cannot distinguish this invalid position from an actual revision change.

## Dock ×

The dock passes its expanded occurrence to remove. For the captured chip, the span branch hands consumeToken [0,28) at the current revision. The span passes the nonempty check but extends beyond detect EOF. The correct chip-only span is [0,1), which keeps the space. The host attempts $replaceDetectSpanWithText and returns whether it applied. The trace does not log that boolean, but the surviving composer chip matches the failed splice. With more surrounding text, a wrong span could also be in bounds and consume unrelated content.

remove ignores the result, deletes records[ref] from the plugin's Map via records.delete, and calls changed(). The dock renders from the surviving host occurrence. Its metadata lookup now yields undefined, so it displays “unavailable” where the file size used to be. The missing record and surviving occurrence explain both visible chips after the click.

## Correct the two call sites

For a clipboard boundary p outside chip interiors, subtract the expansion of every chip ending at or before p. Use all occurrences in the same session snapshot, including those from other sources:

    detect(p) = p − Σ (o.length − 1), for o.offset + o.length ≤ p

Each preceding chip contributes one detect unit in place of o.length clipboard units. At a chip start the chip itself contributes no adjustment yet. At its end the entire adjustment applies. A position strictly inside a serialized chip has no corresponding interior detect boundary.

- In add, set both span endpoints to detect(snapshot.draft.length), using snapshot.draftRev from that snapshot. Refresh after any setDraft and after each accepted insertion, as the loop already does. Keep the existing rollback of a rejected item's provisional record.
- In remove, resolve the clicked occurrence by occurrenceId in the fresh snapshot. For the span branch use start = detect(current.offset), end = start + 1, and that snapshot's draftRev. Converting current.offset + current.length gives the same end. Only delete the record and refresh the dock after confirmed consumption. On false, preserve the record and let the user retry against current state. If the occurrence has already disappeared, reconcile with live occurrences.
- The legacy setDraft fallback slices the published clipboard string, so its slice boundaries are current.offset and current.offset + current.length. Do not use a detect span for that slice. If this fallback is supported, verify the resulting occurrence state before discarding bookkeeping and test that other references survive the full-draft rewrite.

## Regression plan

1. Start empty. Paste screenshot A, then screenshot B in a separate event, using the same filename with different file sizes. Assert two successful insertions, distinct refs, two host occurrences and inline chips, two dock chips with the corresponding sizes, both records present, and no toast. For the captured first chip assert the second insertion uses [2,2) at the current revision. Repeat with two files in one paste to check the per-item snapshot refresh.
2. Start empty, paste A, click its dock ×. Assert the requested span is [0,1), consumeToken returns true, the host occurrence and inline chip disappear, the dock chip disappears, its record is gone, and the separator survives. Paste again and confirm normal insertion and size display.
3. Arrange ordinary text, A, intervening text, B and trailing text. Click B's dock × first. Verify its start accounts for A's expansion and its span width is one. Assert exact preservation of all surrounding text, A's occurrence, inline chip, record and displayed size. Then remove A and verify both views and the Map. Include a preceding chip owned by another source to catch filtering during conversion.
4. Force a revision change between snapshot and consumeToken. Verify false leaves the occurrence, inline chip, record, and dock size intact. Retry using the new snapshot and verify complete removal. Force a stale insertion too and assert only its provisional record is rolled back.

## Before release

Read the host version's published state and occurrence definitions alongside its projection builder, facade implementation and splice helper. For each verb, trace the source and units of each endpoint, chip and separator widths, accepted phases, revision checks, and meaning of its return value. Check the span and bare-token branches separately. Exercise the verb on a document already containing a chip and inspect both editor state and plugin records after success and rejection.

This diagnosis uses only the supplied static excerpts and captured session. The tests above are proposed regressions. No skill was used and there were no scope deviations.
