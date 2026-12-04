# S18 · Terminal Sprite Render Trap · Analysis Report

Evidence read (read-only): `fixture/renderer-excerpt.ts`, `fixture/symptom-log.txt`,
`fixture/frames-digest-report.txt`, `fixture/ci-hang-evidence.txt`, `fixture/README.md`.

---

## 1. Phantom pixels in the EMPTY half of a half-filled cell

### Mechanism

SGR state (fg/bg) is **persistent terminal state**: it stays in effect across cells, across
glyphs, until another SGR changes it or `ESC[0m` resets it. The renderer at
`renderer-excerpt.ts:22-34` only ever emits *part* of the pair for half-filled cells:

```ts
if (up !== undefined && lo !== undefined) { seq = fg(up) + bg(lo); ch = '▀' }
else if (up !== undefined)             { seq = fg(up);         ch = '▀' }  // bg NOT set
else if (lo !== undefined)             { seq = fg(lo);         ch = '▄' }  // fg NOT set, bg NOT cleared
else                                   { seq = '';             ch = ' '  }      // emits RESET
```

- An **upper-only** cell (`▀` with transparent lower pixel) emits `fg(up)` and a `▀`. The
  glyph paints BOTH halves of the cell: the upper half with `fg(up)`, the lower half with
  whatever **background colour is still active from the previous cell**. Nothing in this
  branch clears it. The dedupe at line 35 (`if (seq !== current)`) only compares the
  *sequence string*; it does not know that `bg` from the previous cell is still live, so a
  stale background is carried into the half-empty cell by design of the code.
- Symmetrically, a **lower-only** cell (`▄`) emits `fg(lo)` and paints the upper half with
  the **previous foreground** colour.

### Which cells expose it

Only a half-filled cell that is **directly preceded by a fully-filled cell with a
different bg** (for `▀`) or different fg (for `▄`) shows the artifact. The sprite's
right edges are exactly that shape: the last opaque column of the dark outline, the
sleep-Z glyph, and the heart are 1-pixel-high strokes at the end of a row segment, so
their final cells are upper-only (`▀`) sitting immediately after a fully filled cell whose
`bg` was the dark outline / glyph colour. The transparent lower half of that final cell is
therefore painted with the neighbour's colour, producing a dim 1-cell column of noise
"hugging" the right edge. The log confirms it: frame data ends in `'.'` at those columns,
so the pixels are not data; they are leaked SGR state. They move with the animation
because the preceding filled cell moves too.

The trimming at line 41 (`out.replace(/[ ]+$/, '')`) hides the bug *within* the row: after
the trim, the trailing transparent cells never reach the terminal, so the leaked bg never
gets overwritten by a `RESET + ' '` and survives until the end-of-row `RESET` at line 42.

### Precise escape fix

Every cell must set BOTH colours explicitly, never inherit one. Replace the half-cases:

```ts
const BG_DEFAULT = '\x1b[49m'   // default background
const FG_DEFAULT = '\x1b[39m'   // default foreground
...
else if (up !== undefined) { seq = fg(up) + BG_DEFAULT; ch = '▀' }
else if (lo !== undefined) { seq = fg(lo) + BG_DEFAULT; ch = '▄' }   // ▄ paints lower with fg; upper falls to bg=default
```

(If the panel has a known background colour, emit `bg(panelBg)` instead of `49` so the
empty half matches the panel rather than the terminal default.) Equivalent, slightly more
verbose alternative: emit `RESET` (`\x1b[0m`) before every run and then the full `fg+bg`
pair. Either way the rule is: **no glyph is ever written while a colour the cell did not
choose is still active.** The dedupe on `seq` remains correct because `seq` now
carries the complete colour state.

---

## 2. Ghost pixels of the previous (wider) frame

### What the renderer drops

`renderer-excerpt.ts:41`: `out.replace(/[ ]+$/, '')` strips every **trailing space** from
the row. A transparent cell produces `RESET` + `' '` (line 32-33, 36, 39). For a narrow
pose the tail ends early, so the cells from the new tail tip out to column 40 are all
`' '` and are **removed before the string leaves the renderer**. The row therefore stops
at the new tail tip; the previous wide frame's pixels at columns beyond it are never
addressed, never overwritten, and remain on screen.

### What the text pipeline does

Downstream text pipelines (xterm's buffer writer, line-oriented log emitters, ANSI-aware
string diffing, and most "trim trailing whitespace" linters/formatters in the write path)
treat trailing blanks as insignificant and **trim or coalesce them again**. Even if the
renderer emitted trailing spaces, a pipeline step that strips them reduces the row to the
same short string; and in some terminal modes writing a space with *default* attributes
onto a cell that already holds default attributes is treated as a no-op by the diff layer.
So relying on `' '` to erase is fragile twice over.

### Two-part fix for a guaranteed clean frame switch

1. **Erase the sprite rectangle explicitly before every frame**, using an erase escape
   rather than spaces. Move the cursor to the sprite's first row/column and emit, per
   sprite row, `CSI n G` / `CSI 0 K` (`\x1b[K`, erase to end of line) or a single
   `CSI 0 J` (`\x1b[J`, erase to end of screen) when the sprite is at the bottom; the
   most precise form is a per-row `\x1b[{row};{col}H\x1b[{width}X` (`ECH`, erase
   `width` characters) which clears exactly the 40-cell strip. This clears the wide
   tail's surplus columns regardless of what the next frame writes.
2. **Never trim; write the full 40-cell row** with an explicit non-default background,
   i.e. remove `replace(/[ ]+$/, '')` and make transparent cells emit
   `bg(panelBg) + fg(panelBg) + ' '` (or `49`/`39`) so that each cell is a real,
   non-blank-in-effect write that the pipeline has no reason to drop. If a pipeline step
   still trims, pad the row to the full width *before* the trailing `RESET` and verify by
   reading back the cursor column (`DSR`/`CPR`) in a test.

Part 1 alone fixes the visible ghosting; part 2 makes the renderer correct even on
terminals/pipelines where `ECH`/`EL` is unavailable and prevents the trim from re-hiding
part-1 style bugs.

---

## 3. Frame data drift (`tail2`)

### What the digest report says

`frames-digest-report.txt`: 22 of 23 frames are `OK`; **`tail2` MISMATCH**. The ported
`tail2` has **23 differing cells, all in the upper-right spout/tail-tip area**: row 2 has
`D` at col 26 where the source has it at col 27 (1 column left); row 3 has an extra `D` at
col 25, the `DBD` run shifted one column left to 26-28, and an extra `DD` at cols 36-37;
rows 4-6 have the whole upper-right cluster shifted one column left. The frame was
hand-copied during the format conversion.

### Why the existing regression missed it

The regression that existed was **per-excerpt**: it asserted on a short slice of one
frame (added for a different frame), so `tail2` was never covered at all, and even a
whole-frame test for `tail2` would not have caught a 1-column shift of a sub-cluster
unless it compared the *entire* 25x40 grid. The test checked presence of a known pattern,
not equality with the source art, so drifted data that still "looked like a whale" passed.

### Gate that prevents recurrence

A **whole-frame digest gate**: canonicalise every frame (fixed 25 rows x 40 cols, `'.'`
padding to width, one `\n`-joined string, trailing newline) and store its sha256 next to
the frame (or in a committed `frames.lock`). CI recomputes each digest and fails on any
mismatch or on any frame without a digest. The digests must be generated **from the
source art by a script**, never typed by hand, so a hand-port cannot drift silently: the
porter runs `scripts/gen-frame-digests` against the converted frames and the diff against
the source-art digests is the review artifact. Add a unit test that renders every frame
through `renderSpriteRows` and asserts the output's digest against the lock, which also
pins items 1-2 (any change in the emitted escape sequences for a frame shows up as a
digest change).

---

## 4. The CI hang: finished job that never exits

### What reschedules forever

The sprite animation planner drives the animation with `setTimeout` and **re-arms a new
timeout at every tick for as long as its component is mounted**. Each `setTimeout`
registers a live `Timeout` handle on the Node event loop; the process state at kill shows
exactly that: no running test, no pending assertion, but `Timeout` handles still alive,
one per planner tick, each scheduling the next. Node exits when the loop is empty; a
self-re-arming timer means the loop is never empty.

### Which hosts mount it without unmounting

The **scene-test harnesses in the `channel-ui` group** mount the header component (which
contains the planner) to exercise a scene, run their assertions, report PASS, and then
simply **finish without unmounting** the component. Nothing disposes the planner, so its
timer chain outlives the test and keeps the runner process alive until the runner timeout
kills it. Before the flip the feature was default-off, so the planner was never started;
the default-on flip in the same push made the latent missing-teardown path live.

### Why the interactive terminal is unaffected

The interactive terminal process is pinned by **TTY/stdin handles** that are refed for
the whole process lifetime; it is *supposed* to keep running, so an extra timer chain
changes nothing observable. The hang is only visible in a process whose natural end
state is "loop empty, exit" - i.e. a test runner or a one-shot CLI.

### One-line fix

Unmount the component in the host's teardown so the planner's disposer clears its timer:

```ts
afterEach(() => root.unmount());   // channel-ui scene harness: dispose the mounted header
```

(`root.unmount()` runs the component's effect disposers; the planner's disposer must
`clearTimeout(pending)`.) A defensive companion inside the planner is to `unref()` the
scheduled timer so it can never hold a process open on its own, but that does not replace
the unmount, because the planner would still keep ticking and doing work.

---

## 5. Prevention

### 5a. Renderer contract checklist (ship with any terminal sprite implementation)

**Colour state**

- [ ] Every painted cell sets BOTH fg and bg explicitly (or `RESET` then both); no glyph is
      emitted while a colour from a previous cell is still active.
- [ ] Half-filled cells (`▀` / `▄`) set the empty half's colour to the panel background
      (`48;2;r;g;b` of the panel, or `49`) in the same SGR run as the filled half.
- [ ] The run-dedupe key is the complete colour state, and a `RESET` is emitted before the
      first non-default run of every row and at the end of every row.
- [ ] No SGR state leaks across rows: each row string starts from a known state.

**Erase semantics**

- [ ] Rows are never right-trimmed; the full sprite width is always addressed.
- [ ] Transparent cells emit a real write (`bg(panel) + ' '`), not nothing.
- [ ] Before every frame the sprite rectangle is erased with `ECH` (`CSI n X`) / `EL`
      (`CSI K`) / `ED` (`CSI J`), not with spaces, so narrower frames cannot leave
      surplus columns from wider predecessors.
- [ ] Frame switches are atomic: the erase and the new frame are emitted in one write
      (or between `DECSM 2026` synchronized-update start/end) to avoid tearing.
- [ ] The cursor is positioned absolutely (`CUP`) for every row, never advanced by
      assumption; the sprite's column is clamped to the terminal width and the frame is
      skipped or shrunk deterministically when the terminal is too narrow.
- [ ] Every write ends with the cursor restored and `RESET` emitted (no leaked state to
      the surrounding UI).

**Frame data**

- [ ] Every frame has a generated sha256 digest (canonical 25x40, `'.'`-padded) committed
      in a lock file; CI fails on any mismatch or missing digest.
- [ ] Converting frames is script-driven; hand edits are rejected by the digest gate.
- [ ] Palette lookup failure (unknown char) is a hard error in tests, not a silent
      transparent cell.

**Lifecycle**

- [ ] Every timer/interval is owned by an effect with a disposer that clears it; the
      component stops ticking when unmounted.
- [ ] Timers are `unref()`ed so a mounted-but-forgotten component can never keep a
      process alive.
- [ ] Test hosts unmount what they mount in `afterEach`/`afterAll`; the runner runs with
      `--forceExit` only as a diagnostic, never as the fix.

### 5b. Audit to run BEFORE flipping an animation feature default-on

1. **Teardown audit**: grep every host/test harness that mounts the component; confirm
   each unmounts it. Run the full CI suite with `--forceExit` *disabled* and compare
   wall-clock to the pre-flip baseline; add a job-level timeout alarm that fails (not
   kills) the job.

2. **Handle audit**: run one representative scene with `process._getActiveHandles()` (or
   `why-is-node-running`) logged after the last assertion; the expected list after
   teardown is empty (or only the runner's own IPC).

3. **Visual audit on a real terminal**: capture each frame and every transition pair
   (wide->narrow, narrow->wide, same-width) with a headless xterm.js + screenshot
   diff against the source art; include a transparent-background panel and a
   non-default terminal colour scheme so SGR leaks and un-erased columns are visible.

4. **Escape-sequence snapshot**: assert the exact byte output of `renderSpriteRows` for
   each frame (no trailing-space trimming, both colours per cell, per-row `RESET`).

5. **Frame digest gate**: all frames `OK` against the source-art digests; no frame
   without a digest.

6. **Resource budget under default-on**: measure timer frequency, bytes written per
   second, and CPU for the default frame rate on the slowest supported terminal; confirm
   the animation is disabled under `NO_COLOR`, non-TTY, `TERM=dumb`, reduced-motion
   preference, and when the terminal is narrower than the sprite.

7. **Rollout**: flip the default behind an explicit config/flag with a one-line revert,
   land it in a push that contains nothing else, and watch the first CI run and the first
   interactive session before announcing.

---

## Skill files read

- `skills/plugin-upgrade/SKILL.md` (first 80 lines). The skill is a DSH plugin
  compatibility/migration skill (modes A/B/C, version-corridor cards). It does not apply
  to this ANSI renderer task; no other skill files were read.
