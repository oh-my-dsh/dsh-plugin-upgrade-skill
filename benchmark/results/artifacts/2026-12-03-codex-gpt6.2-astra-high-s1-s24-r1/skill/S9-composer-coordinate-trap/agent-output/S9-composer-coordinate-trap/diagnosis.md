# Attachment insertion and removal on DSH 0.1.2-alpha.3

Both failures in `@org/dsh-attach-input` v0.2.3 come from passing positions measured in the clipboard projection to a verb that edits the detect projection. The same chip has different widths in the two strings.

## Why the first paste succeeds

In `host-input-contract.ts`, `InputState.draft` expands each chip to its `clipboardText`. Each occurrence's offset and length describe a half-open interval in that expanded string. In `EditorProjection.detectText`, each chip occupies exactly one U+FFFC object replacement character. Ordinary text, including the separator space, has the same width in both projections. Use JavaScript string offsets (UTF-16 code units).

In `plugin-client.js`, `add` appends at `start = end = snapshot.draft.length`. In `host-input-facade.ts`, `insertReference` checks phase and compares `span.draftRev` against `this.rev`, then looks up the next character in **detectText** and passes the span to `$replaceDetectSpanWithNodes`. A matching revision permits the attempt. It does not translate or validate a clipboard offset as the desired detect position.

The empty draft starts at position 0 in both projections. The first insert succeeds and appends a separating space. The capture then shows a 28-unit chip and one space. The clipboard end is 29, while the detect end is 2. On paste #2 the plugin supplies [29,29) to an editor whose end is 2. The splice cannot apply there. The host returns false, so the plugin removes the newly staged record and throws the toast. The earlier chip remains, so each retry against that same state repeats the mismatch. No concurrent edit is needed. The same failure can affect item two in a single multi-file paste despite refreshing the snapshot after item one.

## Why × changes the size to “unavailable”

`remove` takes the clicked occurrence's clipboard range and submits it as a span guard. For the captured chip that is [0,28). The intended detect range is [0,1). The span branch of `consumeToken` checks the revision and rejects an empty span, then attempts `$replaceDetectSpanWithText(span, '')`. The oversized range cannot apply in the captured two-unit detect document. With enough following text, a wrong but in-bounds span could instead delete neighbors. The separate bare-token branch checks trimmed clipboard text and clears the draft on equality. The × handler never selects that branch.

The plugin discards the boolean from `consumeToken`, deletes `records[ref]` (a Map entry) and calls `changed()` anyway. The host still publishes the occurrence, so the composer and the occurrence-driven dock both retain the chip. The dock's next `records.get(occurrence.ref)` returns undefined, selecting the literal `unavailable` in place of the file size. The capture did not record the boolean on removal. The failed edit follows from the unchanged occurrence and the host's span semantics.

## Correct both call sites

For a clipboard boundary `p` outside chip interiors, subtract the extra width of every chip entirely before that boundary. Derivation: a clipboard interval of length L contributes only 1 unit to detectText, so crossing it saves L − 1 units.

```text
detect(p) = p − sum(o.length − 1 for all o with o.offset + o.length <= p)
```

Count occurrences from **all** sources. A boundary inside an expanded chip has no corresponding interior detect boundary. These two operations only need the draft end or chip edges.

- **Insert.** For each item, take the end of the current snapshot's draft, convert it with that snapshot's occurrences, and use the result for both ends of the collapsed span. Pair it with the same snapshot's draftRev. Refresh after any draft change and after each accepted insertion. In the trace the next insertion is [2,2).
- **Remove.** Find the clicked occurrence by stable occurrenceId in a fresh snapshot of the same session and verify source/ref. If it has disappeared, skip the edit. Convert its offset by subtracting excess widths of earlier chips. Pass [convertedStart, convertedStart + 1) and that snapshot's revision to the span verb. The trailing space is ordinary text outside the chip. The plugin comment about consuming the whole occurrence describes its clipboard representation only.
- **Bookkeeping.** Commit record deletion and rerender after confirmed removal, preserving any record still needed by another occurrence. On false, keep the record and refresh the view so the user can retry against current state. The legacy `setDraft` fallback slices the clipboard string, so its slice indices remain clipboard indices. The excerpt provides no guarantee that rewriting projected plain text preserves other chip nodes. On a host lacking the span verb, require a verified chip-preserving removal path or retain the record and report that removal is unavailable.

## Regression sequences

1. Start empty. Paste screenshot A, then paste a distinct screenshot B with the same filename. Assert both calls succeed, no toast appears, the two distinct refs occur in order in the composer, and the dock has two matching rows with their own sizes. For the recorded A, assert paste B uses [2,2) after the 28-unit chip and space. Repeat with A and B in one clipboard event to exercise the loop.
2. Starting with only A, click its dock ×. Assert success, the occurrence and both chip views disappear, the record is released, the separator survives, and no unavailable row appears. Paste another screenshot and verify it has one matching occurrence and one ready dock row.
3. Start with ordinary text and insert A then B. Add ordinary text after B. Remove B first. Assert the requested span starts at B's clipboard offset minus A's excess width and spans one detect unit. Check the exact surviving text and spaces, A's occurrence, record and size, and B's absence in both views. Remove A and verify the same invariants. Repeat in the opposite order with a fresh pair, verifying B's new position is read from the refreshed snapshot.
4. Force a revision change between lookup and removal so the host returns false. Assert the still-present chip retains its record and size. Retry with fresh coordinates and verify successful removal. For rejected insertion, assert only the newly staged record is discarded and existing chips and records survive.

## Host-source check before release

At each supported host version, follow the public snapshot fields through the projection and each facade verb to the actual splice or comparison. Record units, chip width, interval endpoints, phase and revision guards, and the meaning of each return value. Exercise one chip before the target and ordinary text after it. That makes both a mistaken start and a mistaken width observable.

Review method: used the supplied plugin-upgrade skill's read-only inspection workflow, compared the two host excerpts against plugin control flow and the supplied capture, and scoped validation to the Web input surface. Repository and installation inventory, baseline execution and a live browser run were outside this fixture-only review. The regression sequences above are proposed tests.
