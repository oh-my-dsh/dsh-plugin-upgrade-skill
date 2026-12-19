# Terminal whale rendering and CI exit

## 1. Phantom pixels within the current frame

At a fully colored cell, the renderer sets SGR 38;2 to the upper pixel's RGB and 48;2 to the lower pixel's RGB, then prints ▀. The terminal retains both attributes until a later escape changes them. At an upper-only cell the renderer sets only the foreground and prints ▀. At a lower-only cell it sets only the foreground to the lower color and prints ▄. Either glyph exposes the terminal background on its uninked half. Immediately after a two-color cell, that half therefore shows the previous lower pixel’s color. The edge of the outline, sleep Z or heart can acquire a phantom half-pixel even though the corresponding source pixel is transparent. The reset on entering a completely empty cell or ending a row comes too late. Comparing the requested sequence with `current` does not restore an omitted background attribute. Evidence: `renderer-excerpt.ts` lines 22–42 and `symptom-log.txt` lines 3–6.

Set the default background explicitly in **both** one-pixel branches. Use `seq = fg(up) + '\x1b[49m'` for ▀ and `seq = fg(lo) + '\x1b[49m'` for ▄. SGR 49 restores the terminal’s default background, including on themed terminals. Keep the RGB background for two colored pixels.

## 2. Ghost pixels from the preceding frame

The loop initially emits one cell for each of 40 columns. For two transparent pixels it emits a space. At line 41, `out.replace(/[ ]+$/, '')` strips the entire run of right-hand erase cells. SGR 0 at line 42 changes future drawing attributes and leaves existing screen cells intact. When the next tail is narrower, no write reaches the old tail tip. A text layout/output stage that trims trailing whitespace can discard ordinary padding even after removing line 41. The evidence identifies the first trim exactly. The brief describes the downstream behavior without supplying its implementation.

1. Preserve the full 40-cell row for every one of the 13 terminal rows, including all-empty rows. Remove the renderer’s right trim and keep the transparent suffix in default-background style.
2. Guarantee physical erasure through the final writer. Preserve the spaces all the way through layout or carry explicit erase cells past the trimming stage. If the pipeline strips ASCII spaces only, a one-column non-breaking space (U+00A0) can represent an erase cell. Confirm it survives the actual pipeline, since trimEnd() also strips U+00A0. For a cursor-addressed backend, at the sprite origin of each row reset the background and erase exactly 40 characters with `\x1b[40X` before overpainting the new row. This also handles an empty row and keeps neighboring UI intact. On an exclusively owned line, reset plus erase-to-end-of-line (`\x1b[K`) after the last drawn cell is another option. Verify the final screen after a wide → narrow transition.

## 3. Hand-port drift

The supplied SHA-256 comparison covers each frame’s 25 source rows. Every listed frame matches except **tail2**, with **23 differing cells** in the upper-right spout/tail-tip region. Row 2 places D at column 26 instead of 27. Row 3 adds D at 25 and DD at 36–37 and shifts the DBD cluster one column left. Rows 4–6 continue that displacement. The visible displaced cluster accounts for only part of the cell-by-cell difference. The existing assertion sampled an excerpt from another frame, so a green result said nothing about tail2. Evidence: `frames-digest-report.txt` lines 4–15.

Restore tail2 from the canonical art. In CI require the same frame-name set and exact shape (25 rows of 40 valid palette characters) for every frame. Hash the entire ordered row data using identical, specified serialization for source and port; compare each SHA-256 with a reviewed source-derived digest keyed by frame name. Fail on missing, extra or mismatched frames and print a per-cell diff. Update the goldens only with a reviewed source-art change.

## 4. Passing tests with a live process

The default-on header starts a planner on mount. Each animation tick schedules the next Node `setTimeout` while the component remains mounted. The channel-ui scene/test hosts finish their assertions with the header still mounted, so unmount cleanup never fires. Each successive referenced Timeout keeps the event loop alive. The log records PASS followed by runner timeout, with 19 idle minutes in one local observation. The interactive TTY already has live TTY/stdin handles, so it stays alive independently and animation can continue. Evidence: `ci-hang-evidence.txt` lines 3–16. The pack identifies the CI group and host behavior but gives no individual harness names.

At the common scheduling site add **`timer.unref()`** immediately after each `timer = setTimeout(tick, delay)`, including the first schedule and every re-arm. A shared browser/Node implementation can optionally call the method where available. The callback can run while other work keeps Node alive, and the timer alone cannot pin process exit. Retain cancellation on disable/unmount to stop work in a still-running host.

## 5. Acceptance checks before default-on

- Check both-colored, upper-only, lower-only and both-empty cells with a terminal-state decoder. Exercise transitions out of a two-color cell, repeated foreground colors, leading and internal blanks, and the last odd source row with a transparent lower half. Assert the actual foreground, default/explicit background and glyph for each cell, plus reset at row boundaries.
- Validate all art dimensions, palette symbols and source-derived full-frame digests. Render each pose through the production text pipeline and compare resulting screen cells. Exercise wide → narrow → empty → wide, check all 40 × 13 cells and verify sentinel cells outside the sprite survive. Include the outline, Z and heart in the visual checks.
- Inventory every header mount, including the interactive CLI, noninteractive scene/snapshot harnesses, command/CI subprocesses and any other actual consumers. Record who unmounts, who keeps stdin open, and which other handles keep each host alive. Audit all initial and recurring timers, listeners and cleanup paths. Check off, on, disable, unmount and remount.
- Run the real channel-ui group with the proposed default in a child process, closed stdin and a bounded exit deadline. Require scene assertions **and natural successful exit** when a consumer leaves the header mounted. Test normal teardown separately and check for duplicate ticks after remount. Verify animation advances during an interactive TTY session. Keep the old default available for rollback if either exit or rendering checks fail.

Applied the supplied plugin-upgrade skill’s read-only inspection mode and its behavioral and wrapper-teardown checks to the supplied evidence. The fixture provides excerpts and recorded observations only. No package/version migration, baseline execution or live validation was applicable to this review. All fixes and tests above are proposed.

