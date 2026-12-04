# S10 · Paste Renaming & Version-Chip Follow-Ups — Analysis Report

Plugin: `@org/dsh-attach-input` v0.2.10 (community Web plugin, lib-only bundle, no build step).
Evidence: `plugin-attachment-flow.js`, `plugin-version-chip.js`, `tags-api-response.txt`, `user-threads.md`.

---

## 1. Follow-up A — renaming design (scored)

### Naming scheme

| Acquisition path | Name assigned |
|---|---|
| Paste, image (`file.type` starts with `image/`) | `paste_image.png`, `paste_image(2).png`, `paste_image(3).png`, … |
| Paste, non-image | `paste_file.<ext>`, `paste_file(2).<ext>`, … (`<ext>` per §2) |
| Drag-and-drop | **unchanged** — `item.path` verbatim |
| File/folder picker | **unchanged** — `item.path` verbatim |

Numbering: the first free number wins, starting with the bare name (no suffix) as number 1, then `(2)`, `(3)`, … Numbers are never reused while the name is taken; after `paste_image.png` is removed, the next paste may take `paste_image.png` again. Numbering is **per base name** (`paste_image` and `paste_file` each have their own sequence) and **per session** (the composer input is per `sessionId`; two sessions never see each other's names). Numbering does **not** depend on extension: `paste_file.pdf` and `paste_file.zip` share the `paste_file` sequence, so a mixed batch yields `paste_file.pdf`, `paste_file(2).zip`, etc. — the extension is derived from each file, the sequence from the base name.

Within one paste batch the scheme is applied sequentially, so a batch of three images yields `paste_image.png`, `paste_image(2).png`, `paste_image(3).png` without any of them colliding with each other (each assignment is made against the live snapshot plus the assignments already made earlier in the same loop).

### Where the rename is applied

In `add()`, **after** `validateItems()` and **before** the per-item loop that builds the record — the rename is a pure function of the item plus the current set of taken names, producing a new item object `{ ...item, path: newName }`. The renamed item is what goes into `record.items`, into `record.label`, and into `insertReference`, so the dock chip and the upload body (§2) both see the same name with no second code path.

The rename must be **scoped to the paste acquisition path only**. The clean way is for the paste handler to tag its items (e.g. `origin: 'paste'`) and for `add()` to rename only items carrying that tag; drop and picker items never carry it and flow through `add()` untouched. Do not infer paste from the file name (e.g. "name is `image.png`") — a dropped file can legitimately be called `image.png` and must keep its name.

Paths that stay untouched:
- drag-and-drop items (real names),
- file/folder picker items (real names),
- `validateItems()` duplicate check — keep it as-is; it still rejects two identical real paths dropped in one batch, which is a genuine user error. The paste rename makes it moot for pastes because the names are unique by construction.

### Authoritative "names already taken" source

The authoritative source is **the composer's own live snapshot** — `input.state.getSnapshot().occurrences` filtered to `source === SOURCE`, reading each occurrence's label/path — i.e. the same place the dock already reads from (`record?.label ?? occurrence.label`). Union that with the names assigned earlier in the current batch (not yet observable in a snapshot taken before the loop).

Why the plugin-side `records` Map alone is the wrong source: `records` is a **derived, best-effort mirror** of the snapshot, and its alive-subscription retires an entry whenever a snapshot momentarily shows no occurrence for that ref (`if (alive || record.inflight !== undefined) return; … records.delete(ref)`). Any transient empty snapshot — composer re-render, session switch, a snapshot emitted between removal and re-insert, React batching — deletes the record even though the attachment is still in the composer. If numbering were computed from `records`, the next paste would see "nothing taken", hand out `paste_image.png` again, and the user gets two attachments with the same name — the exact bug follow-up A is about, reintroduced one level up. The snapshot is the ground truth because it is what the host renders and uploads; `records` only caches it for dock rendering.

---

## 2. Extension rule and what each surface displays (guidance, not scored)

Extension resolution for pasted files, in order:
1. **Original name**: if `item.path` has a final segment matching `/\.([A-Za-z0-9]{1,10})$/`, use that extension, lower-cased. For images this is normally `png` (browsers name clipboard images `image.png`), but a pasted `photo.jpg` keeps `jpg` → `paste_image.jpg`.
2. **MIME fallback**: take the subtype of `file.type` (`image/png` → `png`, `application/pdf` → `pdf`). Apply only when the original name has no usable extension.
3. **No extension** when neither yields one (empty `file.type`, or a subtype like `octet-stream`): `paste_file` with nothing appended — never invent `.bin`.

Dock chip: displays the **renamed base plus extension**, e.g. `paste_image(2).png` — the full user-facing name, so the user can tell screenshots apart. Size and status are unchanged.

Upload body: the `files` entries carry **`path: <newName>`** — the renamed name. The `File`/`size`/`type` fields are unchanged from the original item, so the bytes and content type are still correct. Both surfaces show the same string because they both read `record.items[].path`; nothing displays the original `image.png`, because there is nothing useful to show and the user asked for the rename.

---

## 3. Follow-up B — root cause (scored)

**Root cause: a stale CDN-cached tag page was treated as ground truth, and the chip then displayed the fetched value instead of the running one.**

The capture shows the tags API answered `x-cache: HIT`, `age: 178`, `s-maxage=300` — a page cached before `v0.2.10` and `v0.2.11` were pushed. `latestFromTags()` returned `v0.2.9`, which is **less than** the running `PLUGIN_VERSION = 0.2.10`. The code only checks `semverCmp(tag, PLUGIN_VERSION) <= 0` → "current", and `renderCurrentChip(tag)` prints the **fetched** tag. So a user on 0.2.10, with 0.2.11 already on the remote, was told "already the latest version v0.2.9" — a version older than the one they are running, which is impossible and therefore a lie. "A while later it changed its mind" when the cache expired (`max-age=60`/`s-maxage=300`) and a fresh page showed `v0.2.11`.

The flaw is a category error: the remote value is a *lower bound* on what exists, never an upper bound. A cached response can only under-report. The running version, by contrast, is known locally with certainty (`PLUGIN_VERSION`).

**Display rule the chip should follow:**
- Compare **fetched latest tag** vs **running `PLUGIN_VERSION`** (the two values already in hand).
- `fetched > running` → orange "update available **<fetched>**" chip.
- `fetched === running` → green "already the latest version **<running>**".
- `fetched < running` → **still green "already the latest version <running>", and never mention the fetched tag.** The fetched value is stale by definition here; the running version is the truth. Optionally re-fetch with `cache: 'no-cache'` / a cache-busting query parameter and upgrade to the orange chip if the fresh response is newer — but the green text must always print the running version.
- Fetch failed → offline chip, unchanged.

In short: the **comparison** uses both values; the **displayed version** is always the running one when "current", and the fetched one only when it is strictly newer.

---

## 4. Regression tests (scored)

Follow-up A (unit tests against `add()` with a fake `input` whose `getSnapshot()`/`subscribe()` are controlled by the test):

1. **Sequential paste numbering** — paste three images one at a time → chips are `paste_image.png`, `paste_image(2).png`, `paste_image(3).png`; upload `files[].path` matches.
2. **Batch paste numbering** — one paste event with two images → `paste_image.png`, `paste_image(2).png` (no intra-batch collision).
3. **Drop and picker keep real names** — drop `image.png` and `report.pdf`, pick `notes.txt` → all three keep their names verbatim even when a `paste_image.png` already exists. (Pins the scoping to the paste path.)
4. **Numbering survives a momentary empty snapshot (the records-cache trap)** — paste one image → `paste_image.png`; emit a snapshot with `occurrences: []` then a snapshot with the occurrence present again; assert the `records` entry was retired (documenting the cache behaviour) **and** that the next paste still becomes `paste_image(2).png`, not `paste_image.png`. This test fails if numbering reads `records`.
5. **Numbers are per session** — session A has `paste_image.png`; pasting in session B yields `paste_image.png`, not `(2)`.
6. **Number reuse after removal** — remove `paste_image.png` from the composer; next paste becomes `paste_image.png`.
7. **Mixed extensions share one `paste_file` sequence** — paste `a.pdf` then `b.zip` → `paste_file.pdf`, `paste_file(2).zip`.

Follow-up B (unit tests against `startUpdateChip()` with `fetch` mocked):

8. **Stale cache below running version** — `PLUGIN_VERSION = '0.2.10'`, mocked tags `[v0.2.9, v0.2.8]` → chip is green **and its text contains `v0.2.10` and does not contain `v0.2.9`**. This is the exact reported bug and fails on v0.2.10 code.
9. **Genuine latest** — tags `[v0.2.10, …]`, running 0.2.10 → green `v0.2.10`.
10. **Real update** — tags `[v0.2.11, v0.2.10]`, running 0.2.10 → orange update chip showing `v0.2.11`.
11. **Prerelease/odd tags ignored** — `[v0.3.0-rc.1, v0.2.10]` → green `v0.2.10`.
12. **Offline / timeout** → offline chip, never "latest".

---

## 5. lib-only release hygiene (scored)

- **Hand-inlined `PLUGIN_VERSION`**: the constant is duplicated between `package.json` and `lib/client.js`. Every release must edit both in the same commit; the release checklist should `grep -n "PLUGIN_VERSION = '" lib/client.js` and diff it against `package.json#version` before tagging. Longer term, since there is no build step to inline it, either (a) have the host expose the loaded plugin's version from its manifest so the chip never hardcodes it, or (b) add a one-line pre-publish script that fails if the two disagree. A version mismatch in either direction makes the chip lie again.
- **Bundle syntax check**: with no build step, nothing compiles the bundle before it ships. Before tagging, run `node --check lib/client.js` (and any other `lib/*.js`) on the exact files that will be published — a stray syntax error otherwise surfaces only in users' browsers at load time. Also verify the bundle stays within the plugin host's CSP (the chip's `fetch` to `api.github.com` must be an allowed connect-src, else the offline chip is what every user sees).
- **How users receive the update**: there is no host-side update endpoint for this plugin, so the chip cannot install anything — it can only **inform**. The update reaches users only when the plugin is redistributed through whatever channel the host loads it from (the Web plugin catalog/bundle registry, or the user re-installing manually). The orange chip must therefore link to the release page (`https://github.com/org/dsh-attach-input/releases/tag/<tag>`) or show the install command rather than promising an in-place update, and its copy should say "update available" not "click to update". The green chip must not imply the host has checked anything beyond the tag list.
- **Cache hygiene for the tag check**: add `cache: 'no-cache'` (or a `?t=` cache-buster) to the tags fetch so the chip prefers a fresh page; this narrows the stale window but does not remove it, which is why the display rule in §3 is still required.
- **Recorded-output snapshots**: if the dock chip text is part of any recorded client snapshot, bump the expected output with the renamed labels in the same release.
