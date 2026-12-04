# Whale sprite renderer and animation audit

## Phantom edge pixels

In `renderer-excerpt.ts`, a two-color cell selects the upper color as foreground (SGR 38;2) and the lower color as background (48;2), then prints ▀. Both attributes stay active until changed. At the next upper-only or lower-only cell the renderer changes just the foreground. A ▀ paints its top half in foreground and exposes the old background below. A ▄ paints its bottom half in foreground and exposes the old background above. This explains why a one-sided edge beside the outline, sleep Zs or heart can show color in a transparent pixel. The tail-end row reset arrives after the glyph was painted. A fully empty cell on transition from a colored run already emits a reset.

Set `seq = fg(up) + '\x1b[49m'` in the upper-only branch and `seq = fg(lo) + '\x1b[49m'` in the lower-only branch. SGR 49 explicitly selects the terminal's default background before the glyph. Both one-sided branches can now share the existing sequence cache safely. Retain the row-end reset so color does not leak into surrounding text.

## Ghosts on wide-to-narrow switches

Every frame has 40 columns of data, but `out.replace(/[ ]+$/, '')` drops the ASCII spaces generated for transparent cells after the last mark. When the shorter visible tail is drawn over the wider one, cursor movement and SGR reset leave the old terminal contents at the omitted positions. Even retaining the spaces in this function is insufficient if the text layout or output pipeline trims trailing whitespace before painting.

1. Emit every column of every paired row, including transparent suffixes and all-empty rows. Remove the renderer's suffix trim. The output rectangle is 40 by 13 terminal cells, including the unpaired 25th pixel row.
2. Make the final painter overwrite the whole rectangle at the same origin. Use a fixed-width terminal write path that preserves those default-background blank cells through layout, or explicitly erase the 40-cell row span in default background before drawing its visible content (e.g. CSI 40 X at the row origin on a supporting terminal). A bounded erase also protects neighboring UI. Verify bytes or screen state after the real text pipeline. The fixture shows the renderer's trim directly but does not identify the downstream text implementation.

## Frame data drift

`frames-digest-report.txt` records one SHA-256 mismatch, the hand-copied `tail2`. All other named frames match. It counts 23 differing grid positions in the upper-right cluster. Row 2 puts D at column 26 instead of 27. Row 3 has a shifted DBD and extra Ds at 25 and 36–37. Rows 4–6 continue the one-column shift. The symptom log describes the visible cluster, while the digest comparison counts all changed cells. The existing regression sampled an excerpt of another frame, so it could pass with this error intact.

Restore the affected rows from source art. In CI, check the complete set of frame names, dimensions and palette symbols, then compare SHA-256 of all 25 full rows of each frame against independently pinned source-art digests. Use identical, documented row serialization on both sides. Require deliberate source-art review for digest updates and print differing coordinates on failure.

## Finished CI process

`ci-hang-evidence.txt` records passing channel-ui scene checks followed by an idle process with live Timeout handles. Each animation planner tick schedules its successor with `setTimeout`. The channel-ui scene/test hosts mount the header and finish without unmounting it, so unmount cleanup never breaks the chain. Each new Node timeout is referenced by default and keeps the event loop alive. Enabling animation by default activated this path. In the interactive product the TTY/stdin already keeps the process alive, so the same chain does not change exit behavior there.

After **each** scheduling call, including every re-arm, add `timer.unref?.()` where `timer` is the returned handle (account for numeric browser handles in a shared type declaration). The tick can still run while the host is alive, and the process can exit when its other work is done. Keep the existing handle for cancellation and clear pending work on unmount or disable.

## Acceptance and rollout

- Test two-color, upper-only, lower-only and empty cells through a terminal-state decoder. Exercise transitions directly after a contrasting two-color cell, repeated styles, row boundaries and the odd final row. Assert glyph, foreground and default background where transparent, and neutral attributes on return.
- Render successive frames through production layout into a prefilled terminal grid. Compare every cell with an independently drawn new frame after wide → narrow → blank switches, and check the neighboring UI survives the repaint.
- Gate every full frame against the source manifest, including shapes, missing frames and unexpected additions. Keep visual transition checks alongside the data checks.
- Before changing the default, inventory each host that mounts the animated header, including interactive TTY, noninteractive or one-shot renderers and scene/test harnesses. Trace scheduling, re-arming, disable and unmount paths, including hosts that finish without cleanup. Inspect timer references and any other live handles.
- Run the default-on channel-ui job and each one-shot host in a child process with real timers. Let checks finish and assert natural exit within a short deadline even when the header stays mounted. Compare with default-off, and verify interactive animation and unmount cancellation still work. Gate the rollout on these exit and rendering checks.
