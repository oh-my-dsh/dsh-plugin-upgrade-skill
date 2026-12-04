# S9 · Composer Coordinate Trap — diagnosis report

Plugin: `@org/dsh-attach-input` v0.2.3 · Host: DSH 0.1.2-alpha.3 · Evidence: `plugin-client.js`, `console-session.txt`, `host-input-facade.ts`, `host-input-contract.ts`.

## Summary

Both symptoms are one defect: the plugin computes spans in **clipboard-text coordinates** (`InputState.draft` / `Occurrence.offset` / `Occurrence.length`, where a chip expands to its `clipboardText`) but the host verbs `insertReference` and `consumeToken` splice the **detect-text projection** (`EditorProjection.detectText`, where a chip is exactly one U+FFFC). Every splice after the first chip is out of range and returns `false`. The insert path turns that `false` into the misleading toast; the removal path ignores the `false`, deletes its own bookkeeping anyway, and the dock then renders `unavailable`.

## 1. Why paste #1 succeeds and every later paste fails

### What the plugin computes (`plugin-client.js:21-32`)

```js
start: snapshot.draft.length, end: snapshot.draft.length, draftRev: snapshot.draftRev
```

`snapshot` is `input.state.getSnapshot()`, i.e. `InputState`. Per `host-input-contract.ts:26`, `InputState.draft` is the *clipboard-text projection* — “chips expanded to their clipboard form”. After paste #1 the capture shows `draft = "[attachment: screenshot.png] "` (29 chars) with one occurrence `[0, 28)`. So the plugin asks for `start = end = 29`.

### What the host guard compares against (`host-input-facade.ts:14-27`)

`insertReference(ref, span)` has two gates:

1. `span.draftRev !== this.rev → false` — the CAS. The plugin re-snapshots after `setDraft` and after every accepted insert (`plugin-client.js:15,37`), so `draftRev` is current and **this gate passes**. The composer did not change; the toast text is wrong about the cause.
2. `$replaceDetectSpanWithNodes(span, nodes)` — the splice. Per the facade header comment (lines 3-4) this splices the **DETECT text**, and per `host-input-contract.ts:36` `detectText` is the “Trigger/TokenSpan coordinate text (chip = one U+FFFC)”. After paste #1 `detectText = "\uFFFC "` — 2 characters. Offset 29 is outside the document, the splice does not apply, `applied` stays `false`, and the verb returns `false`.

The JSDoc on `insertReference` says so directly: `@param span - pick-time span snapshot (detect coordinates)`. The plugin is passing a clipboard coordinate into a detect-coordinate parameter.

### Why “first works, later fails” is the signature

The two projections are only equal while the document holds no chip: with an empty draft both are `""` and offset `0` is valid in both. The moment one chip exists the projections diverge by `(occurrence.length − 1)` = 27 characters for the first chip: clipboard end = 29, detect end = 2. Every subsequent end-of-draft insert asks for an offset ≥ 29 against a detect text of length 2, so *every* later paste fails, not only the second — exactly what the capture records at `[12:40:05]` (`insertReference returned false; no second chip anywhere`). A revision mismatch would be intermittent and would be repaired by re-snapshotting; a coordinate-space mismatch is deterministic from the second chip onward, which is what the users observe.

Same root cause, second detail: the `tail === ' '` check (`host-input-facade.ts:18`) is also evaluated on `detectText`, so once the plugin passes a correct detect offset the host still adds the separator space itself; the plugin's own trailing-space logic in `add` (`plugin-client.js:13-16`) operates on `draft`, which is fine because the separator is plain text in both projections.

## 2. Why × turns the chip into `unavailable` instead of removing it

Removal path, step by step (`plugin-client.js:43-60`, capture `[12:40:30]`):

1. `end = occurrence.offset + (occurrence.length ?? 1)` → `0 + 28 = 28`. `Occurrence.offset/length` are declared “in the clipboard-text projection” (`host-input-contract.ts:14-17`), so this is again a clipboard span `[0, 28)`. The comment at lines 47-48 (“the removal must span `occurrence.length`, not one character”) is the contract misread made explicit: in the coordinate space the verb consumes, the occurrence **is** one character.
2. `input.consumeToken({ kind: 'span', span: { start: 0, end: 28, draftRev } })`. Guard path (`host-input-facade.ts:37-44`): `draftRev` equals `this.rev` (fresh snapshot, phase `plain`), `start !== end`, so both early-returns are skipped; then `$replaceDetectSpanWithText(guard.span, '')` splices `[0, 28)` on a 2-character detect text → does not apply → `applied = false` → verb returns `false`. The chip node is untouched; the composer chip stays, matching “composer chip still present”.
3. The plugin **discards the return value** (line 51; capture line 18: “returned (not inspected by the plugin code)”). There is no `if (!consumed)` branch — unlike `add`, which checks `accepted`.
4. `records.delete(occurrence.ref)` runs unconditionally (line 58), then `changed()` re-renders the dock.
5. The dock renders from the composer's occurrence list (the chip is still there, so it is still listed) and looks up `records.get(occurrence.ref)` for the size label (`plugin-client.js:63-65`). The record is gone, so `record === undefined` → meta `unavailable`. The chip stays because the edit failed; the label degrades because the bookkeeping was updated as if the edit had succeeded. That is the precise split the user sees: chip remains, label becomes `unavailable`, “records no longer contains the ref” (capture line 20).

Note on the fallback branch (`plugin-client.js:55-56`): `setDraft(draft.slice(0, offset) + draft.slice(end))` *is* self-consistent (both `draft` and `setDraft` are clipboard-text), but it is unguarded by `draftRev`, rebuilds the whole document as plain text (every remaining chip is flattened to its clipboard text and loses its node identity), and never runs on 0.1.2-alpha.3 because `consumeToken` exists. It is not a safety net for this bug.

## 3. Fix direction

### The conversion rule (derived from the host excerpts)

From `host-input-contract.ts`:

- `Occurrence`: “the occurrence occupies exactly [offset, offset+length)” in the clipboard-text projection (line 16).
- `detectText`: “chip = one U+FFFC” (line 36); `clipboardText`: “chip = clipboardText” (line 38).
- `occurrences` is the “InputState-compatible occurrence view (clipboardText coordinates)”, “sorted by offset” (lines 30, 40-41).

So the two projections differ **only** inside chips: a chip is `occ.length` characters in clipboard text and exactly 1 character in detect text. Outside chips the texts are identical character for character. Therefore, for a clipboard offset `c` that is on an occurrence boundary:

```
detect(c) = c − Σ (occ.length − 1)   for every occ with occ.offset + occ.length ≤ c
```

and an occurrence's detect span is `[detect(occ.offset), detect(occ.offset) + 1)` — always exactly one U+FFFC, never `occ.length`.

Convenient consequences that the plugin needs:

- End-of-draft insert point: `detectEnd = snapshot.draft.length − Σ (occ.length − 1)` over **all** occurrences (= `detectText.length`).
- Chip removal span: `{ start: detect(occ.offset), end: detect(occ.offset) + 1, draftRev }`.
- Separator: `insertReference` appends a space unless `detectText[span.end] === ' '` (`host-input-facade.ts:18-23`). Since the character right after an occurrence is outside any chip, it is the same in both projections, so `snapshot.draft[occ.offset + occ.length] === ' '` is a valid test for “a separator follows this chip”; the removal may extend `end` by one in that case to take the host-added space with the chip.
- Offsets strictly inside an occurrence have no detect counterpart; the helper must snap them to the occurrence start (or reject them) rather than compute a fractional shift.

### Where to apply it

Insert path (`add`, `plugin-client.js:21-32`):

```js
const detectEnd = snapshot.draft.length - chipShrink(snapshot.occurrences, Infinity); // = detectText.length
const accepted = input.insertReference({ ...ref }, { start: detectEnd, end: detectEnd, draftRev: snapshot.draftRev });
```

Keep the existing `if (!accepted)` handling, but change the message: a `false` from `insertReference` means either a revision race or an invalid span; after the fix, log `span`, `draftRev`, `draft.length` and `occurrences.length` alongside it so the two causes are distinguishable next time.

Removal path (`remove`, `plugin-client.js:43-60`):

```js
const start = toDetectOffset(snapshot.occurrences, occurrence.offset);   // = Σ shift of preceding chips
const end = start + 1 + (snapshot.draft[occurrence.offset + occurrence.length] === ' ' ? 1 : 0);
const consumed = input.consumeToken({ kind: 'span', span: { start, end, draftRev: snapshot.draftRev } });
if (!consumed) return;                 // keep the record; the chip is still in the composer
records.delete(occurrence.ref);
changed();
```

The return value must gate the bookkeeping: `records.delete` is only correct once the host confirms the chip is gone. A `false` should leave the dock unchanged (optionally surface a short “could not remove” toast) so the dock never shows a chip whose record no longer exists. The `setDraft` fallback must either apply the same revision check (`getSnapshot().draftRev === snapshot.draftRev` immediately before) or be removed; it is not coordinate-safe with respect to other chips.

Do not change the occurrence bookkeeping to detect coordinates — `Occurrence` is published in clipboard coordinates and is what the dock should keep using; convert only at the two verb call sites.

## 4. Regression test plan

Drive the real facade (or a faithful fake implementing `host-input-facade.ts` with a Lexical-like document that keeps `detectText` and `clipboardText` separately) and assert on `input.state.getSnapshot()` after every step, plus the dock's rendered output and the toast log. All sequences start from a fresh session with an empty composer.

| # | Sequence | Must assert |
|---|----------|-------------|
| R1 | paste A | `insertReference` returns `true`; `draft === "[attachment: A] "`; `occurrences.length === 1` with `[0, len(clipboardText)]`; exactly one dock chip with size label; no toast |
| R2 | paste A, paste B | second `insertReference` returns `true`; `occurrences.length === 2`; `occurrences[1].offset === occurrences[0].offset + occurrences[0].length + 1`; two dock chips, two composer chips; no toast |
| R3 | paste A, paste B, paste C | all three accepted; `occurrences.length === 3`; offsets strictly increasing and non-overlapping; dock shows three chips with byte labels |
| R4 | type text, paste A | chip inserted after the typed text; `occurrences[0].offset === typed.length + 1` (plugin's separator space); draft ends with a space |
| R5 | paste A, type text, paste B | B lands at the end of the draft after the typed text, not at offset 0 |
| R6 | paste A, paste B, click × on A | `consumeToken` returns `true`; `draft === "[attachment: B] "`; `occurrences.length === 1` with `[0, len]` for B; dock shows only B; `records` has B only; composer chip B intact with its node identity (not flattened) |
| R7 | paste A, paste B, click × on B | `consumeToken` returns `true`; `draft === "[attachment: A] "`; dock shows only A |
| R8 | paste A, click × on A | `draft === ""`; `occurrences.length === 0`; dock empty; `records.size === 0`; no `unavailable` text anywhere |
| R9 | paste A, type trailing text, click × on A | only the chip (and its separator) is removed; the trailing text remains verbatim |
| R10 | paste A; force a `draftRev` mismatch (edit the composer between snapshot and `consumeToken`, or call with a stale `snapshot`) then click × | `consumeToken` returns `false`; **dock still shows the chip with its size label** (record kept); composer chip still present; no `unavailable` |
| R11 | same stale-rev injection on the insert path | `insertReference` returns `false`; record deleted (existing behavior); toast/log includes span, draftRev and detect length; a retry after re-snapshot succeeds |
| R12 | paste A with phase ≠ `plain` | `add` throws the existing “Wait for the current input operation” error before touching records; `remove` is a no-op; nothing changes in the dock |
| R13 | paste two files in one paste (`items.length === 2`) | both accepted in one `add`; offsets consistent per R3 |

Unit tests for the helper itself (pure function, no editor):

- `toDetectOffset(occurrences, c)` for `c` at every boundary of a two-chip draft matches `detectText.indexOf('\uFFFC', previous + 1)` and the chip ends.
- `detectEnd === detectText.length` for drafts with 0, 1, 3 chips and with text between chips.
- Offsets inside an occurrence snap to the occurrence start (or throw, whichever the helper documents).
- A draft with a chip whose `clipboardText` is 1 character long (e.g. `/x` is 2, so use a 1-char label) yields shift 0 — guards against an off-by-one that assumes `length − 1 ≥ 1` only.

Both R2/R3 (repeat interaction) and R6–R10 (removal, including the failed-removal bookkeeping case) are the sequences that must stay green; R2 and R8 are the minimal pair that reproduces the two user reports.

## 5. Maintainer routine before calling input-machine verbs (not scored, for completeness)

1. Read the verb's JSDoc `@param` for the coordinate space, not just the type name: `TokenSpan` is “detect coordinates” by documentation (`host-input-facade.ts:11`); the type alone does not say so.
2. Identify every projection the contract publishes (`detectText`, `clipboardText`, `InputState.draft`) and write down, for each value you read, which projection it belongs to. In this host: `getSnapshot()` → clipboard; `TokenSpan` → detect; `occurrences` → clipboard.
3. Check what the verb splices (`$replaceDetectSpanWith*` → detect; `setDraft` → clipboard) and make the call site's coordinate space match the splice target with an explicit conversion — never rely on the two coinciding.
4. Treat every `boolean` return from a facade verb as a result: gate bookkeeping on it; never fire-and-forget.
5. Test with ≥ 2 chips in the composer before release; an empty composer cannot distinguish the two projections, so a single-paste smoke test is blind to this class.
6. On every DSH upgrade, re-read `contract/input.ts`, `editor/projection.ts` and `input/facade.ts` and diff the projection comments and verb guards; re-run R2/R6 first.

## Files

- `report.md` — this report.
