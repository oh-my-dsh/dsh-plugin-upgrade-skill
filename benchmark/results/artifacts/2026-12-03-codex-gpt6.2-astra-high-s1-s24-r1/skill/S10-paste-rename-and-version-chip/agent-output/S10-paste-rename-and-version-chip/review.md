# @org/dsh-attach-input · post-release review of v0.2.10

## Clipboard naming

Change the file branch of the paste handler. Once it has extracted clipboard files and resolved the target composer, normalize their attachment paths **before** calling the shared `add(sessionId, items)`. Equivalently, pass an explicit paste origin and normalize as the first operation in that branch of `add`, before `validateItems`. Two clipboard items called `image.png` would otherwise fail validation before either receives a name. Preserve the original File, bytes and MIME type. Drop, file picker and folder picker continue to pass their original paths, including folder-relative paths. Plain-text paste keeps its existing handling.

At insertion time, read **the target session’s live composer** with `inputFor(sessionId).state.getSnapshot()`. Seed a set from the labels/attachment paths of its current attachment reference occurrences, including names introduced by drop or picker. The occurrence label remains available even when its record is gone. The dock itself already falls back to `occurrence.label`. The `records` map is a payload/lifecycle cache: its subscription deletes a non-inflight record as soon as one snapshot lacks its reference. A subsequent snapshot can again contain that reference and its name. Allocating from the map alone would issue the same name twice. The set inside `validateItems` also starts empty for every call, so it cannot detect names taken in earlier pastes.

For each clipboard item in order, choose `paste_image` for an image (image MIME type, or a recognized image suffix if MIME is missing) and `paste_file` for other files. Keep the usable final extension of the original basename first. If absent, map the MIME type to a conventional extension, e.g. `image/png → png`, `image/jpeg → jpg`, `application/pdf → pdf`. For unknown type and no extension, use the bare stem. Try the unsuffixed name first, then the smallest free integer starting at 2 in parentheses immediately before the extension. Reserve each chosen full name in the set before naming the next item. Thus three PNGs get `paste_image.png`, `paste_image(2).png`, `paste_image(3).png`. Two PDFs get `paste_file.pdf` and `paste_file(2).pdf`. A free lower number can be reused after removal. Allocate and insert synchronously for each paste, or serialize overlapping pastes for the same composer if an asynchronous boundary intervenes.

Feed the assigned path into `item.path`, the record label and the inserted reference’s label. The user sees the same assigned name on the dock chip, including after fallback to the occurrence label, and in the upload’s `files[].path`. The source File may still report `image.png`.

## Version chip

The recorded Git refs include v0.2.10 and v0.2.11. About 90 seconds after the latter push, the captured GitHub tags endpoint returned a page topping out at v0.2.9. Its headers report `x-cache: HIT`, `age: 178` and `s-maxage=300`. A browser hard refresh could still receive that intermediary’s older page. The client correctly picked the largest stable tag it *saw*. Its display bug is in `startUpdateChip`: the older-or-equal branch passes that fetched value into `renderCurrentChip`. No comparison can discover v0.2.11 in a response that omits it.

Normalize a leading `v` and compare the highest valid stable remote tag numerically by SemVer against the running bundle’s `PLUGIN_VERSION`. If remote > running, show the update action naming the **remote** version. For remote ≤ running, show the **running** version, e.g. “Running v0.2.10”, which also reads correctly during cache lag. If keeping the existing green current-state copy, its version argument must still be the local one. With an unavailable or unusable response, indicate that the update check is unavailable. Handle timeout/rejection as well as an empty stable list. A later fresh check can announce v0.2.11 while the installed bundle still runs v0.2.10.

## Regression coverage before release

| Scenario | Observable assertion |
|---|---|
| Fresh composer, two clipboard PNGs both named image.png in one paste, then a third in another paste | All three insert successfully, with the base name, (2), (3). Each dock label, occurrence label and upload path matches, bytes are intact. |
| Live composer has paste_image.png and paste_image(3).png, including an occurrence whose record was retired on a transient empty notification | Restore those occurrences without repopulating the map. The next paste takes (2), and the next (4). A separate empty session starts at the base. |
| Paste two PDFs, an extensionless image/jpeg, and a photo whose original suffix is .jpeg | Get paste_file.pdf, paste_file(2).pdf, paste_image.jpg and paste_image.jpeg. |
| Drop a file, pick a file, and pick a folder containing a named file | Real names and relative paths survive to chip and upload. A dropped paste_image.png occupies the base for a subsequent pasted PNG. |
| Local 0.2.10, mock the captured v0.2.9/v0.2.8/v0.2.7 response | Current chip displays v0.2.10. It never labels v0.2.9 current or proposes a downgrade. This exercises numeric ordering across 9 and 10. |
| Same bundle, equal tag v0.2.10, then a fresh unordered list including v0.2.11 | Equal displays local v0.2.10. Newer displays an update to v0.2.11 while local remains 0.2.10. Ignore prerelease/malformed tags on this stable channel. |
| Network rejection, timeout or empty stable list | Show check unavailable without a false latest-version claim. |

## Lib-only release and delivery

Choose a new patch release for the fixes if v0.2.11 is already published. Set the plugin version in package.json and every hand-inlined release marker (in particular `PLUGIN_VERSION` in the shipped lib/client.js) together. Check the package version, distributed bundle constants and release tag agree. Run `node --check lib/client.js` and syntax-check every other changed shipped JS entry, then exercise the behavior cases against those distributable files before tagging. There is no build step to regenerate a stale literal.

The chip discovers and advertises a release. With no host-side update endpoint for this plugin, the user must explicitly update/reinstall the plugin through its installation channel (for example, select the new tagged release in the plugin manager where supported), restart/reload DSH Web as required to serve the new bundle, then refresh the client and verify the new running version. Pushing a tag or refreshing an old installation does not install the release.

## Review scope

Used the supplied plugin-upgrade skill in read-only inspection mode and checked the attachment and version-chip excerpts against the issue threads and captured response. The evidence pack contains excerpts, so the regression suite and release commands above are proposed checks. No install, release, host migration, runtime test, or fixture edit was performed. No rollback is required.

