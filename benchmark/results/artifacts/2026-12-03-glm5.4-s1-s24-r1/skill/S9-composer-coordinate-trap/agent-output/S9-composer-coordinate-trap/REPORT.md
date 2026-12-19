# S9 · Composer Coordinate Trap — diagnosis report

Plugin: `@org/dsh-attach-input` v0.2.3 · Host: DSH 0.1.2-alpha.3 · Mode: read-only diagnosis (skill Mode A / post-upgrade regression diagnosis).

Thesis: both symptoms are one defect. The plugin computes every span it hands to the input-machine verbs in **clipboard-text coordinates** (`InputState.draft`, `Occurrence.offset/length`), while `insertReference` / `consumeToken` interpret a `TokenSpan` in **detect-text coordinates** (`EditorProjection.detectText`, one chip = one U+FFFC) and splice that text. The plugin reads the `InputState` side of the published contract and ignores the `EditorProjection` side that documents the second coordinate system.

## Evidence (all from the fixture, nothing executed)

`host-input-contract.ts`:
- `InputState.draft` — "Clipboard-text projection of the editor document (chips expanded to their clipboard form)"; `Occurrence.offset/length` are "in the clipboard-text projection".
- `EditorProjection.detectText` — "Trigger/TokenSpan coordinate text (chip = one U+FFFC)"; `clipboardText` — "InputState draft text". So the same document has two coordinate systems, and the comment on `detectText` names the `TokenSpan` as belonging to it.
- `InputState.draftRev` — "Monotonic editor revision (span CAS compares against this)": the `draftRev` the plugin copies is the right value for the revision guard.

`host-input-facade.ts`:
- `insertReference(ref, span)`: guards `phase`, then `span.draftRev !== this.rev`, then reads `this.projection.detectText.slice(span.end, span.end + 1)` for the tail and calls `$replaceDetectSpanWithNodes(span, nodes)`. Both the guard and the splice are on `detectText`.
- `consumeToken({kind:'span'})`: guards `draftRev`, `start === end`, then `$replaceDetectSpanWithText(guard.span, '')` — again a detect-text splice.

`plugin-client.js`:
- insert: `start: snapshot.draft.length, end: snapshot.draft.length` (line 29–30) — clipboard coordinates.
- remove: `start: occurrence.offset, end: occurrence.offset + occurrence.length` (line 49, 53) — clipboard coordinates.

## 1. Why paste #1 succeeds and every later paste toasts

Numbers from `console-session.txt` after paste #1: `clipboardText` = `[attachment: screenshot.png]` (28 chars) + separating space ⇒ `draft.length` = 29. In detect coordinates the document is `U+FFFC` + space = 2 chars. The plugin has just been told this by the snapshot: `occurrences = [{ offset: 0, length: 28, … }]` — one occurrence whose clipboard length is 28 but which is a single detect character.

Paste #2: plugin sends `{ start: 29, end: 29, draftRev }`. `draftRev` is fresh (line 37 re-snapshots), so the revision guard passes; the failure is the span itself: 29 lies 27 characters past the end of the 2-character `detectText`. `$replaceDetectSpanWithNodes` cannot map that span to a node range and returns `false` ⇒ `apied = false` ⇒ `insertReference` returns `false` ⇒ line 33–35: record deleted and the toast text thrown. The toast text blames a concurrent change, but nothing changed: the plugin passed the revision guard and failed on coordinates.

(Also, had the span been in range but the chip not last, the `tail` probe `detectText.slice(span.end, span.end+1)` would read the wrong character and the host would append a redundant space — the same misread leaks into the separator logic.)

Why "first works, later fails" is the signature:
- Empty composer: `draft.length === detectText.length === 0`. The two coordinate systems coincide, so `{0, 0}` is correct by accident. (With pre-existing plain text and no chip they also coincide — which is why this bug hides in a "paste into typed text" test.)
- Each inserted chip widens the gap by `clipboardText.length − 1` (here 27). From the first chip on, `draft.length > detectText.length`, so any end-of-draft span is out of range in detect coordinates. The error is deterministic for every later paste, on every session that already contains a chip, and the divergence grows by 27 per attachment.
- A genuine "composer changed" race would be intermittent and would hit paste #1 too. "Deterministic from the second paste" is the fingerprint of a coordinate mismatch, not of a revision race.

Exact mismatch: plugin computes span offsets as **clipboard-text offsets** (sum of chip `clipboardText` lengths + text); host guard/splice compares and slices against **detect-text offsets** (each chip = 1 × U+FFFC). The value that is correct is `draftRev`; the values that are wrong are `start`/`end`.

## 2. Why × turns the chip into `unavailable`

Removal path, step by step:
1. `remove(sessionId, occurrence)` with the host-reported occurrence `{ offset: 0, length: 28, ref }`.
2. Line 49: `end = 0 + 28`. Line 51–54: `consumeToken({ kind: 'span', span: { start: 0, end: 28, draftRev } })`.
3. Host: `draftRev` matches, `0 !== 28`, so both guards pass. `$replaceDetectSpanWithText(span, '')` is asked to splice `[0, 28)` out of a 2-character `detectText` (`U+FFFC `, or `U+FFFC U+FFFC ` = 3 after paste #2 would have worked). The range does not bound the chip node; the splice does not apply and `consumeToken` returns `false`. The capture records exactly this: `consumeToken(...) returned (not inspected by the plugin code)`, `composer chip still present`.
4. Plugin bookkeeping: line 50–54 ignores the return value, then line 58 `records.delete(occurrence.ref)` and line 59 `changed()` re-render the dock **unconditionally**.
5. The host `InputState.occurrences` still contains the occurrence (the editor was not edited), so the dock still enumerates it. The renderer (line 63–65) does `records.get(occurrence.ref)` → `undefined` → the `record === undefined` branch → label `unavailable`. The composer chip is untouched because the splice never applied.

So the chip is not "stuck": the host still owns a live occurrence whose plugin-side record was deleted on the assumption that the consume succeeded. The two halves of the plugin state (host occurrences vs. `records`) now disagree, and `unavailable` is the renderer's name for that disagreement. The same wrong coordinate feeds both verbs; the second bug is the first bug plus a missing result check.

Note the asymmetry inside the plugin: the fallback branch at line 56 (`setDraft(draft.slice(0, offset) + draft.slice(end))`) uses `offset/end` against `snapshot.draft`, which **is** clipboard text, so that path is coordinate-correct. The defect lives only in the `consumeToken` branch — a sign the author assumed `consumeToken` spans are draft spans.

## 3. Fix direction

Rule, derived from `EditorProjection` (contract lines 34–42): `detectText` is `clipboardText` with every occurrence's `clipboardText` replaced by exactly one U+FFFC. Therefore for a clipboard offset `c`:

```
detectOffset(c) = c − Σ (occ.length − 1)  for every occ with occ.offset + occ.length ≤ c   (occurrences sorted by offset)
detectSpanOf(occ)  = { start: detectOffset(occ.offset), end: detectOffset(occ.offset) + 1 }   // chip = one U+FFFC
```

Plain text contributes 1 char to both systems; a chip contributes `length` to `clipboardText` and 1 to `detectText`. Everything between two coordinates is plain text, so the subtraction of whole preceding occurrences is exact. No rounding, no DOM reads, no trial values. Sanity check against the capture: `detectOffset(0) = 0`, chip span `{0, 1}`; `detectOffset(29) = 29 − 27 = 2` = end of `U+FFFC `, so paste #2 must send `{ start: 2, end: 2 }`, and then `detectText.slice(2, 3) === ''` ⇒ the host appends its own separating space, which matches the paste-#1 layout ("chip inserted after the draft text", then space).

`draftRev` is copied unchanged from the latest `getSnapshot()` immediately before the call — it is the CAS token the host compares against `this.rev`, and it is already right.

Call sites:

Insert path (`add`, lines 27–32): replace `start/end: snapshot.draft.length` with `detectEnd = detectOffset(snapshot.draft.length, snapshot.occurrences)`; pass `{ start: detectEnd, end: detectEnd, draftRev: snapshot.draftRev }`. If inserting relative to a specific chip rather than the end, use `detectOffset(occ.offset)`/`+1`. Keep the `snapshot` re-read after `setDraft` (line 15) — `setDraft` bumps `draftRev`. Keep the `if (!accepted)` handling, but change the message: `false` now means "phase/revision/splice refused", not "composer changed"; distinguish by re-reading `draftRev`.

Removal path (`remove`, lines 49–58): build the span as `detectSpanOf(occurrence)` (start `detectOffset(occ.offset)`, end `+1`) with `draftRev: snapshot.draftRev`; **check the boolean**: only `records.delete(ref)` + `changed()` when `consumeToken` returned `true`; on `false`, re-snapshot and either retry once with the fresh `draftRev` or leave the record and surface a toast. Never delete the record before the host confirms the splice. Drop `occurrence.length ?? 1` — `length` is required in the contract and is never the detect length. Leave the `setDraft` fallback as is (clipboard coordinates are correct there), but it must only run when `consumeToken` is absent, not when it returned `false`.

Do not "fix" this by reading the DOM selection or by using `occurrenceId` to find a node: the facade excerpt exposes only span/bare-token guards; `occurrenceId` is the shell's identity for the chip NodeKey, not an address these verbs accept.

## 4. Regression test plan

Use a fake input machine that implements the two facade bodies verbatim over a tiny projection model (clipboard ⇄ detect) so the coordinate system is exercised, not mocked away. Assert on return values, on `InputState.occurrences`, and on the rendered dock meta.

T1 · repeat paste (the reported bug). Empty composer → paste A → assert `insertReference` returned true, `occurrences.length === 1`, `occurrences[0].offset === 0`, `length === 28`, `draft === "[attachment: screenshot.png] "`. Paste B (same filename, different size) → assert returned true, `occurrences.length === 2`, second occurrence `offset === 29`, draft ends with two chips, no toast. Paste C → 3 occurrences. (Before the fix: B returns false.)

T2 · paste into typed text. Draft `"hello"` → paste A → occurrence offset 6, draft `"hello [attachment: …] "`. Then paste B → offset 35 (= 6 + 28 + 1). This covers the pre-chip coincident case and the first post-chip insert in one sequence.

T3 · trailing-separator logic. Draft `"hello"` (no trailing space) → the plugin's `setDraft("hello ")` runs → paste → assert exactly one space between text and chip and one after the chip (host tail probe must see `''`, not a mis-read character). Then paste again with draft ending in a space already → assert no double space.

T4 · remove first of two. After T1: click × on chip A → assert `consumeToken` returned true, `occurrences.length === 1`, the surviving occurrence is B with `offset === 0`, `draft` starts with `[attachment:`, dock shows one chip with a byte-size label, `records` has exactly B.

T5 · remove last. After T1: × on chip B → one occurrence remains at offset 0, dock meta is `humanBytes(sizeA)`, never `unavailable`.

T6 · removal after typed prefix. After T2: × on A → draft is `"hello "` + chip B + space; B's offset is 6. Guards the `detectOffset` subtraction with non-zero plain text before the chip.

T7 · stale revision. Hold `draftRev` from before an external edit, click × → `consumeToken` must return false and the plugin must keep the record and the dock must still show the size (not `unavailable`). This pins the "do not delete before confirmation" rule.

T8 · refused splice keeps bookkeeping consistent. Force the fake to return false from the splice (out-of-range span) → assert `records` still contains the ref and dock meta is not `unavailable`. (Before the fix with the current code this is the × bug; after the fix the only way to reach it is T7.)

T9 · fallback branch. Remove `consumeToken` from the fake → × on chip A of two → draft becomes chip B + space, `occurrences.length === 1`. Guards that the clipboard-coordinate fallback keeps working and is not "fixed" with detect coordinates.

T10 · unit test of `detectOffset`/`detectSpanOf`. Table: empty (0→0); one occurrence, c = 0/28/29 → 0/1/2; two occurrences, c = 29/57/58 → 2/3/4. Assert `detectSpanOf(occ)` is always `{x, x+1}`.

Invariants every sequence must end with: `records.keys()` ≡ `occurrences.map(o => o.ref)` filtered to `SOURCE`; no dock chip ever renders `unavailable` unless the host occurrence's `source` is not `SOURCE`.

## 5. Routine source checks before calling input-machine verbs (guidance)

1. Read the published contract file for the verb's parameter types, not just the verb name. Here `TokenSpan` is documented on `EditorProjection.detectText` ("Trigger/TokenSpan coordinate text"), while the plugin only read `InputState`.
2. When a contract exposes two projections of one document, find the sentence that states the mapping (chip = one U+FFFC vs chip = `clipboardText`) and write the conversion as one named, unit-tested function. Never pass a value from one projection into a verb documented in the other.
3. Read the verb body's guards in order (phase → revision CAS → splice) and map each `false` to its real cause; do not reuse one error message for all of them.
4. Treat every boolean return from a verb that mutates host state as a precondition for updating plugin-side mirrors of that state.
5. Run the "second interaction" test — the first interaction against an empty/initial state cannot distinguish coordinate systems, revision tokens, or idempotency defects. Any test that only ever does one paste, one ×, one send is not coverage for these verbs.
6. Grep the host source for the exact guard expression (`draftRev !== this.rev`, `$replaceDetectSpanWith`) on every host bump; these are pre-stable APIs and the 0.1.2-alpha.3 corridor card set carries no card for the input facade — absence of a card is not evidence of no change (SKILL.md Mode C step 4: cards are a curated list, not a complete API diff).

## Skill usage note

Task handled under skill Mode A (read-only inspection / diagnosis); no configuration, dependency, or source write was performed. The 0.1.2-alpha.3 card set (DSH-0.1.2-A3-01/02) and the troubleshooting table contain no row for input-machine coordinate semantics, so the correction rule above is derived from the fixture's host contract and facade excerpts only.

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/troubleshooting.md` (full)
- `skills/plugin-upgrade/references/v0.1.2-alpha.3.md` (full)
- `skills/plugin-upgrade/references/**` and `SKILL.zh-CN.md`: ripgrep for `composer|insertReference|consumeToken|detectText|coordinate` (matching lines only; no file read in full)

Fixture files read (read-only): `README.md`, `console-session.txt`, `host-input-contract.ts`, `host-input-facade.ts`, `plugin-client.js`.
