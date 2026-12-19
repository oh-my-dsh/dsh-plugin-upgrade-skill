# S18 · Terminal Sprite Render Trap · Analysis Report

Source: `fixture/renderer-excerpt.ts`, `symptom-log.txt`, `frames-digest-report.txt`, `ci-hang-evidence.txt` (read-only; nothing under fixture/ was touched).

## 1. Phantom pixels in the EMPTY half of a half-filled cell

### Mechanism: SGR background (and foreground) state persists across cells

The renderer emits an SGR sequence only when the *sequence string* changes (`if (seq !== current)`), and for a half-filled cell it emits **only the foreground**:

- full cell (upper+lower): `fg(up) + bg(lo)` → `▀`
- upper-only cell (lower is `.`): `fg(up)` → `▀`  **background untouched**
- lower-only cell (upper is `.`): `fg(lo)` → `▄`  **background untouched**
- empty cell: `RESET` → ` `

SGR attributes are terminal state, not per-glyph. A `▀` glyph paints its lower half with the *current background colour*, whatever cell set it. So when an upper-only cell follows a full cell, the `bg(lo)` issued by the full cell is still active and the lower (nominally transparent) half of the half-block is painted with the previous cell's lower-pixel colour. The same leak applies to a `▄` cell: its upper half takes the stale background. Because the dedupe suppresses the sequence for consecutive upper-only cells (`seq === current`), the stale background is *never* refreshed for the whole run of half cells — every one of them is contaminated, and the contaminating colour is whatever the last full cell to the left happened to carry.

### Which cells expose it

Exactly the cells whose row data has a pixel in one half and `.` in the other, **immediately to the right of a full cell**. In the whale art these sit on right-edge silhouettes where the shape steps down/up by one pixel rather than two: the top/bottom of the dark outline curves, the tops of the sleep-Z strokes, and the heart's upper lobes. Interior half cells are rare (the body is mostly solid), and on the *left* edge the half cells follow the row start (`current === ''`) or an empty `RESET`, so there is no stale background to inherit. That is why the artifact appears as a one-cell-wide column of dim colour hugging only the right edges and moves with the animation: it is the previous column's lower-pixel colour, repainted wherever the outline steps.

### Precise escape fix

Half-filled cells must set **both** halves explicitly. Emit a background for every non-empty cell so no SGR state is inherited:

```ts
const DEFAULT_BG = '\x1b[49m'   // or bg(terminalDefault) if the host paints a background
```

- upper-only: `seq = fg(up) + DEFAULT_BG` + `▀`
- lower-only: `seq = fg(lo) + DEFAULT_BG` + `▄`
- empty cell: keep `RESET` + ` ` (already correct — `seq === ''` triggers `RESET`).

Keeping the background inside `seq` also keeps the dedupe correct: consecutive cells with identical (fg,bg) still collapse to one sequence, while a full→half transition always emits a new sequence and clears the stale background. Equivalently one can emit `RESET` before every half cell, at the cost of more bytes. After the fix the only SGR state that persists across cells is one the next cell has explicitly redefined.

## 2. Ghost pixels of the previous frame after switching to a narrower frame

### What the renderer drops

`let row = out.replace(/[ ]+$/, '')` trims trailing spaces from every rendered row. The empty cells that make up the right part of a narrow pose are exactly the cells that would overwrite the wide pose's tail; by trimming them the renderer emits a short row and never addresses those columns again. The terminal keeps whatever glyph/colour was last written there — the wide frame's tail stays on screen.

### What the text pipeline does

The row strings then pass through the terminal text pipeline, which strips trailing whitespace from each line before writing/diffing it to the screen buffer. So even if the renderer padded a row with spaces, the padding is removed before it reaches the terminal; a line that ends in the sprite's last visible pixel never erases the cells to its right. Trimming and erasing are conflated: whitespace is treated as *absence of content* rather than as *content to paint*.

### Two-part fix that guarantees a clean frame switch

1. **Renderer: paint the full canvas, not the visible extent.** Every frame is rendered onto a fixed-width canvas (the maximum width across all frames, 40 columns); rows never shrink between frames. Trailing transparent cells are emitted, not trimmed.
2. **Pipeline: carry the erase in a control sequence, not in spaces.** Terminate every sprite row with `ESC[0m` then `ESC[K` (EL — erase to end of line) so the surplus columns are erased by the terminal regardless of whitespace stripping, and exempt sprite rows from trailing-whitespace trimming (or trim only *before* the trailing EL). For a frame switch also home the cursor to the sprite's top-left cell before writing so each row's EL targets the right line.

With both parts, a narrower frame overwrites its own columns with pixels and eruses the rest with EL; the previous frame cannot survive.

## 3. Frame data drift (tail2)

### What the digest report says

sha256 over each frame's 25 rows versus the source art: all frames match **except `tail2`** — 23 differing cells, all in the upper-right spout/tail-tip area: row 2 has `D` at col 26 instead of col 27 (one column left), row 3 has an extra `D` at col 25, the `DBD` cluster at cols 26–28 shifted left by one, and an extra `DD` at cols 36–37; rows 4–6 have the whole upper-right cluster shifted one column left. This matches symptom 3 (a 6-pixel cluster at the wrong position). The frame was hand-copied during the art conversion.

### Why the per-excerpt regression missed it

The regression added later is *excerpt-based*: it compares a small slice of one (different) frame, chosen for that frame's bug. It never reads `tail2`, and even if it had, an excerpt test only asserts the cells inside the excerpt — drift in the upper-right cluster is outside any excerpt covering, say, the fin. Hand-ported data is exactly where full-frame comparison is needed, because the error is positional (a shift), not a missing palette char, so it looks locally plausible.

### Gate that prevents recurrence

A **whole-frame digest gate**: for every frame in the source art, compute sha256 over the 25 rows (and assert row count and row length == 40) and compare against digests derived from the *source* art, not from the ported data. The gate runs in CI on every change to the sprite frames or the source art; any frame not present in the digest table fails (so a new hand-ported frame cannot bypass it), and the source-art digests are the single source of truth — regenerating them from the ported frames is forbidden. Optionally also diff the ported frame against the source frame cell-by-cell on failure to print the differing (row, col) list for the author.

## 4. The CI hang: finished but never exits

### Mechanism

After the feature flipped default-on, every scene check in the `channel-ui` job mounts the header component, which mounts the sprite animation planner. The planner schedules its next tick with `setTimeout(tick, delay)`, and each tick re-arms a new timeout for as long as the component is mounted. The job's assertions all pass, but the process does not exit because Node keeps the event loop alive while any timer handle is pending: there is always one live `Timeout` — it is re-armed before it fires — so the loop never drains. The process sits idle until the runner's timeout kills it (19 minutes observed vs ~3 minutes before). The evidence's process state confirms it: no running test, no pending assertion, live handles of kind `Timeout`, one per tick.

### Which hosts mount without unmounting

The scene-check hosts (`channel-ui` group) mount the header component to render a scene, run their assertions, and finish **without unmounting** it, so no disposer ever clears the timer chain. The same planner in a host that does unmount (or in the product) is cleaned up, which is why the leak is specific to these test hosts.

### Why the interactive terminal is unaffected

The interactive terminal is a long-lived process whose stdin/TTY handles already keep the event loop alive for its entire lifetime; one more pending timer changes nothing about its exit behaviour — it exits when the TTY closes, not when the loop drains. The CI job, by contrast, is expected to exit as soon as the tests finish, so the re-arming timer is the only thing keeping it alive.

### One-line fix

```ts
const t = setTimeout(tick, delay); t.unref()   // or: setTimeout(tick, delay).unref()
```

so the animation timer never holds the event loop open; additionally (defensive, not required for the fix) the planner should `clearTimeout` in its unmount disposer and the scene-check hosts should unmount the header component after asserting.

## 5. Prevention

### Renderer contract checklist (ship with any half-block sprite implementation)

- [ ] Every non-empty cell emits **both** fg and bg; no cell inherits SGR state from its neighbour (half cells set the empty half to the default background, e.g. `ESC[49m`).
- [ ] Sequence dedupe compares the full (fg, bg) pair, never fg alone.
- [ ] Every row ends with `RESET`; a row may never end inside an open colour.
- [ ] Rows are rendered at a fixed canvas width (max width over all frames); the renderer never trims trailing transparent cells itself.
- [ ] Every row ends with `ESC[K` after `RESET` so surplus columns are erased by the terminal, independent of whitespace handling.
- [ ] The text pipeline does not strip trailing whitespace from sprite rows, or strips only content before the trailing EL.
- [ ] Frame switches home the cursor to the sprite origin and repaint the whole sprite area (no partial-row updates across frames).
- [ ] All frame data is machine-derived from the source art; hand edits are forbidden.
- [ ] Whole-frame digest gate over every frame against source-art digests is green (row count and width asserted).
- [ ] Animation timers are `unref()`'d (or cleared on unmount) so a mounted component cannot keep a process alive after the work is done.
- [ ] Golden ANSI snapshot tests cover: a full→half transition, a wide→narrow frame switch, and a frame switch after trimming pipeline stages.

### Audit BEFORE flipping an animation feature default-on

1. **Host inventory**: list every host that mounts the animated component (product screens, scene checks, storybooks, snapshot harnesses). For each, confirm it unmounts, or that the timers are unref'd/cleared on unmount. Grep for `setTimeout`/`setInterval` in the planner and check `unref`.
2. **Exit test**: run each CI job that mounts the component with the flag on and assert the process exits promptly after the tests (a job-level timeout or an explicit `process._getActiveHandles()` check in a smoke test).
3. **Erase semantics**: replay wide→narrow and narrow→wide switches on a real terminal and in the headless screen buffer; confirm no previous-frame pixels remain and that the pipeline's trailing-whitespace handling does not undo row padding.
4. **SGR state audit**: for every frame, assert that no half-filled cell follows a cell with a different bg without an intervening sequence — or simply snapshot the rendered ANSI and review the half cells at the right edge.
5. **Data integrity**: regenerate the frame digest report from the source art and require all frames OK; for any new frame, confirm it was generated, not hand-ported.
6. **Rollout**: keep the flag default-off until items 1–5 are green on the same revision; flip the default in a separate change from the feature so a regression bisects to one commit; keep a kill switch.
