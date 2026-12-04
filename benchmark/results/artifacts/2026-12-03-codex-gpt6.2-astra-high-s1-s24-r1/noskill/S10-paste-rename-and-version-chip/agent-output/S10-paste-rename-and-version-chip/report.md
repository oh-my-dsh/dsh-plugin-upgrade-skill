# Paste names and version reporting for @org/dsh-attach-input

## Allocate the name at clipboard intake

Give add() an acquisition source, defaulting to the existing preserve-name behavior. Pass paste only from the clipboard-file handler. At the start of add(), get inputFor(sessionId) and its current composer snapshot. For a paste, copy the incoming items with their new paths **before validateItems()**. Otherwise two image.png files in one paste would fail the old duplicate check before they could be given distinct names. Keep the original File object, bytes and media type. Drag-and-drop, file selection and folder selection should pass their original paths through validation and insertion, including relative directories.

Seed a set with the path labels of existing attachment occurrences in **this composer's live snapshot**, including names originally acquired by drop or picker. For this plugin, read the attachment occurrence's own label for SOURCE even if its ref has no entry in records. The records subscription can delete a non-inflight record on one transient empty snapshot and unsubscribe. If its occurrence reappears, the composer still contains that name while records has forgotten it. A module-wide records scan can also count another session's names. validateItems() starts with an empty set per call and therefore cannot detect collisions with earlier pastes.

Use paste_image for image/* and paste_file for other files. Preserve a usable final extension from the original basename, normalizing case. For an extensionless name, map the MIME type to its usual extension (for example image/png to png, image/jpeg to jpg, application/pdf to pdf). Use bin for an unknown extensionless binary file. This changes the name only. For each item, try the full candidate paste_image.png or paste_file.pdf, then (2), (3), and so on immediately before the dot. Pick the **smallest available** suffix and reserve the whole candidate in the set immediately, including during a multi-item paste. A gap at (2) is reusable even when (3) exists. Different stems or extensions have independent candidates. Keep allocation and reference insertion synchronous within the composer's add operation, or serialize competing additions per composer if they can interleave.

Use the chosen path for item.path, record.label and the inserted occurrence.label. The dock then shows the same name with or without its cached record. The upload's files[].path comes from record.items[].path, so a second pasted PNG appears as paste_image(2).png both on the chip and in the upload.

## Compare a remote candidate with the running bundle

The captured tags endpoint returned HTTP 200 with x-cache: HIT, age: 178 and s-maxage=300 about 90 seconds after the push. Its highest stable tag was v0.2.9. The captured remote refs include both v0.2.10 and v0.2.11. A hard refresh can still receive that upstream cached list. The comparison selected the current-version branch correctly for the data it had, but renderCurrentChip(tag) printed the stale remote value and described it as latest.

Compare the highest valid stable tag returned against the hand-inlined PLUGIN_VERSION using numeric semantic version components after normalizing the optional v prefix. If remote > running, show “Update available: v0.2.11” for that remote target. For remote <= running, pass the local version to the green chip and say “Running v0.2.10”, formatting the prefix just once. The chip can advertise v0.2.11 once the list includes it. An empty or failed check should report update status unavailable and may still show the running version.

## Regression coverage before release

| Exercise | Expected observation |
|---|---|
| Paste two image.png files together and another in a second event | Validation succeeds. The occurrence, dock and captured upload path agree on paste_image.png, paste_image(2).png and paste_image(3).png in order. |
| Drop a real file named paste_image.png, then paste a PNG | Drop keeps its path and paste takes (2). Remove (2) with (3) still present and repeat. The new paste reuses (2). A separate composer starts at the base name. |
| Trigger the subscription with an empty snapshot, restore an occurrence named paste_file.pdf while its record is absent, then paste a PDF | The restored dock chip falls back to occurrence.label. Allocation still sees paste_file.pdf and chooses paste_file(2).pdf. |
| Paste named and extensionless images and documents, including a name with a suffix different from its MIME-derived extension | Original usable suffix wins. Extensionless items use MIME fallback. Repeated PDFs follow the same numbering as PNGs. Verify the upload path and bytes. |
| Drop a named image, pick a named file and pick a folder with nested paths | Each keeps the real path in the composer and upload. Ordinary duplicate-path validation still applies to unchanged batches. |
| Run 0.2.10 against a captured or mocked tags page headed by v0.2.9, then v0.2.10, then a refreshed page containing v0.2.11 | Older and equal pages display local v0.2.10. The refreshed response displays an update to v0.2.11. Assert rendered text and branch separately to catch both the label bug and lexical number comparison. |
| Supply unordered tags including a prerelease, then an empty list and a rejected fetch | Use the highest stable release. Empty/error cases display unavailable status without claiming latest. |

## Ship the actual lib bundle

Edit the distributed lib/client.js directly. For the fix release, match every hand-inlined version constant, including PLUGIN_VERSION, to package.json and the intended v-prefixed release tag. Check the packaged bundle with node --check lib/client.js and exercise the regression cases against that bundle. There is no build step to regenerate it. Include the fixed lib files in the published plugin package or release artifact.

The chip is a notification. Direct users to the new release and have them explicitly install the newer plugin package or replace/reinstall their existing copy through their usual installation method, then reload the host and verify the running version. Publishing a tag or hard-refreshing the old installation does not install a new bundle. This plugin has no host-side update endpoint.

Prepared from the five local fixture files. No skill used, no fixture edits, installations, network access or release actions. Regression cases are proposed checks. No implementation or tests were run.
