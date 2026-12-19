# S10 · Paste Renaming & Version-Chip Follow-Ups — report

Plugin: `@org/dsh-attach-input` v0.2.10 (community Web plugin, lib-only bundle, no build step).
Mode: read-only inspection (skill Mode A). No fixture, skill, or plugin file was modified; nothing was executed from the fixture.
Evidence: `fixture/plugin-attachment-flow.js`, `fixture/plugin-version-chip.js`, `fixture/tags-api-response.txt`, `fixture/user-threads.md`.

## 1. Follow-up A — renaming design (scored)

### Naming scheme
- Pasted **image** (`file.type` starts with `image/`): `paste_image.png`, `paste_image(2).png`, `paste_image(3).png`, … (extension per §2).
- Pasted **non-image** file: `paste_file.<ext>`, `paste_file(2).<ext>`, …
- The first occurrence carries no suffix; the suffix starts at `(2)`. Counters are independent per (session, stem): `paste_image` and `paste_file` do not share a sequence, and sessions do not see each other.
- Files from **drag-and-drop** and the **file/folder picker** keep `item.path` verbatim — even when that real name happens to be `image.png` or collides with an existing `paste_image.png`. The existing in-batch `validateItems` duplicate check continues to apply to them unchanged.

### Where the rename is applied (and what stays untouched)
- All three paths funnel into `add()`, so the acquisition path must be carried into `add()`: either `add(sessionId, items, { origin: 'paste' | 'drop' | 'picker' })` or an `origin` field stamped on each item by the paste handler. The rename happens **only** in the `origin === 'paste'` branch, inside the per-item loop of `add()`, *before* the record is built (`label`, `items`, and the `insertReference` payload all receive the renamed path). Everything else in `add()` is unchanged for drop/picker.
- Untouched: `validateItems` (drop/picker semantics), the `insertReference` call for non-paste items, the alive-subscription bookkeeping, and the drop/picker handlers themselves.
- Because `item.path` is what flows into `record.label` (dock chip), the upload body (`files: record.items.map(item => ({ path: item.path, ... }))`), and `insertReference`, renaming the path at that one point makes chip, upload path, and composer reference agree. Keep the browser's original `item.file.name` on the record as `originalName` if a tooltip is wanted later; it is not used for display.
- Apply the rename to **every** pasted file (not only when it collides) — the request is a unified scheme, and a conditional rename would produce a confusing mix of `image.png` and `paste_image(2).png`.

### How the number is chosen
- Candidate = `${stem}` for n=1, `${stem}(${n})` for n>=2. Choose the smallest n >= 1 whose candidate (full name with extension, compared case-insensitively) is **not already taken**.
- The taken set is recomputed **per item, after each `insertReference`** (the loop already refreshes `snapshot = input.state.getSnapshot()`), so two pasted images in one batch land as `paste_image.png` and `paste_image(2).png` without a separate in-batch tally.
- A file added later by drop that is literally named `paste_image.png` occupies that name; the next paste skips to `paste_image(2).png`.

### Authoritative 'names already taken' source
The composer's own live attachment state for this session: `input.state.getSnapshot().occurrences` filtered to `o.source === SOURCE && o.sessionId === sessionId`, taking each occurrence's label/path. That is the set the user is looking at in the dock and the set the composer will upload; it is by construction in sync with what a collision would actually affect.

Why a plugin-side `records` cache alone is the wrong source:
1. **It under-reports by design.** Each record owns a subscription that retires the entry (`unsubscribe(); records.delete(ref)`) on *any* snapshot where `alive === false && record.inflight === undefined`. The callback re-reads the snapshot synchronously and treats a momentarily empty occurrence list (composer re-render, session switch/rebind, occurrence list rebuilt during a state transition) as removal. After that the attachment is still in the composer but gone from `records` — a rename based on `records` would hand out `paste_image.png` a second time, which is exactly the bug the follow-up is about, one step removed.
2. **It is keyed by `ref`, not by name**, so it would need a secondary name index that has to be kept consistent with retirement — more state that can drift from the composer.
3. **It never knows about drop/picker names** whose records were already retired, so 'taken' would be incomplete.
4. The records Map is a rendering/ownership cache, not a source of truth; the composer state is the truth the plugin does not own and must read. A name-index cache may serve as a hint, but the final `taken` check must read the snapshot.

Related fix worth folding in: the retirement predicate should require the record to be absent from a stable snapshot (or check the session's occurrence list rather than treating an empty list as deletion) — otherwise the dock chip loses its `record.label` fallback and falls back to `occurrence.label`, which for pasted files would again be the browser name.

## 2. Extension rule and what each surface displays (guidance)

- **Original name first.** If the pasted `File.name` has an extension (`image.png` -> `png`, `report.PDF` -> lower-cased `pdf`), use it. This preserves fidelity for anything the browser named correctly.
- **MIME fallback.** Only when the name has no extension, map `file.type` through a small table: `image/png->png`, `image/jpeg->jpg`, `image/gif->gif`, `image/webp->webp`, `image/svg+xml->svg`, `image/bmp->bmp`, `application/pdf->pdf`, `text/plain->txt`, `application/zip->zip`, plus the common audio/video types the maintainer cares about. Unknown or empty `file.type` -> **no extension** rather than a guessed one (`paste_image` / `paste_file`), so nothing pretends to be a format it is not. Never derive the extension from the stem; the stem is the kind, the extension is the format.
- Counter key: key on the stem only (`paste_image`), so `paste_image.png`, `paste_image(2).jpg` is one sequence; pick one rule and pin it with a test.
- **Dock chip** displays `record.label` = the renamed full name (`paste_image(2).png`); for drop/picker it stays the real name. Since `insertReference` receives the renamed path, the `occurrence.label` fallback agrees with `record.label`.
- **Upload path** (`files[].path`) sends the same renamed name, so the host-side upload, the model-visible path, and the chip are identical. The browser clipboard file has no real path anyway, so nothing is lost; for drop/picker the real path is still sent unchanged.

## 3. Follow-up B — root cause and the display rule (scored)

### Root cause
Two defects compounded:
1. **A cached remote value was treated as ground truth.** `latestFromTags()` fetched `GET /repos/org/dsh-attach-input/tags?per_page=10` with no cache directives. `tags-api-response.txt` shows what the GitHub API served ~90 s after `v0.2.11` was pushed: `cache-control: private, max-age=60, s-maxage=300`, `x-cache: HIT`, `age: 178`, body `v0.2.9, v0.2.8, v0.2.7` — a CDN page older than both pushes (`v0.2.10` and `v0.2.11` absent, though `git ls-remote` proves both tags exist). The reduce over that page is correct; the input is stale. The user's 'a while later it changed its mind' matches the 300 s shared-cache expiry.
2. **The 'already latest' chip printed the fetched tag, not the running version.** `startUpdateChip()` computed `semverCmp('v0.2.9', '0.2.10') <= 0` -> `renderCurrentChip(tag)` -> '… already the latest version v0.2.9'. Even with a fresh page, the current chip has nothing to say about a newer tag; with a stale page it asserts an **older** tag as 'latest' next to a locally-known running version that is already newer.

### Display rule
- Compare exactly two values: **remote latest** (`latestFromTags()`, `v` stripped, semver-compared) and **running version** (`PLUGIN_VERSION`, the constant baked into the bundle that is executing).
- `remote > running` -> update chip: 'attach-input **v0.2.11** available (you have v0.2.10)'.
- `remote === running` -> green current chip: '✓ attach-input v0.2.10 is the latest'.
- `remote < running` -> **this is proof the fetch is stale** (the running build came from a tag that exists on the remote, so a correct remote list cannot be older than it). Do **not** render 'already latest' with a remote value. Either render the current chip with the **running** version (`v${PLUGIN_VERSION}`), or render a neutral 'could not refresh release info' chip. Never show the fetched older tag.
- `remote === undefined` (offline, timeout, non-OK, malformed) -> offline chip, as today.
- **Rule of thumb: the green chip always prints the running version; only the update chip prints a remote tag, and only when it is strictly greater.**
- Hardening (secondary, not a substitute): send `cache: 'no-store'` and a `?_=${Date.now()}` query to bypass the browser cache (the `s-maxage=300` CDN page may still be served — which is why the running-version floor above is the real fix); optionally fall back to `GET /repos/.../releases/latest`; optionally compare against the host's installed-plugin inventory instead of the hand-inlined constant (§5).

## 4. Regression tests that would have caught both (scored)

Run with `node --test` against `lib/` directly (no build step). Composer state is a fake `input` with a mutable `occurrences` array and `subscribe()`.

### Follow-up A
- **A1 sequential pastes:** paste `image.png` x3 -> labels `paste_image.png`, `paste_image(2).png`, `paste_image(3).png`; upload `files[].path` equals each label.
- **A2 same batch:** one `add()` with two `image.png` items -> `paste_image.png`, `paste_image(2).png`.
- **A3 non-image + independent counters:** paste `image.png`, `notes.pdf`, `image.png` -> `paste_image.png`, `paste_file.pdf`, `paste_image(2).png`.
- **A4 drop/picker untouched:** `add(..., { origin: 'drop' })` with `image.png` -> label `image.png`; picker the same; the existing in-batch duplicate error still fires for two identical drop paths.
- **A5 real-name collision with the scheme:** drop `paste_image.png`, then paste `image.png` -> `paste_image(2).png` (the snapshot, not the records map, is consulted).
- **A6 records cache is not the source (the scored case):** paste once, then fire the alive-subscription with a snapshot whose `occurrences` is momentarily `[]` (retiring the record), then paste again -> the second paste is `paste_image(2).png`, **not** a duplicate `paste_image.png`. This test fails on v0.2.10's cache-only logic by construction.
- **A7 extension fallback:** `File` named `image` with `type 'image/jpeg'` -> `paste_image.jpg`; `type ''` -> `paste_image` (no extension); `report.PDF` -> `paste_file.pdf`.
- **A8 cross-session isolation:** paste in session A, then in session B -> both get `paste_image.png`.

### Follow-up B
- **B1 stale page (the fixture):** mock `fetch` to return `tags-api-response.txt` (`v0.2.9...`) with `PLUGIN_VERSION = '0.2.10'` -> chip text must **not** contain `v0.2.9`; must contain `0.2.10`. This is the exact production failure.
- **B2 equal:** remote `v0.2.10`, running `0.2.10` -> green chip, text contains `v0.2.10`.
- **B3 newer:** remote `v0.2.11`, running `0.2.10` -> update chip, text contains `v0.2.11` and `0.2.10`.
- **B4 offline / timeout / malformed JSON / `res.ok === false`** -> offline chip; no throw.
- **B5 version-constant gate:** `PLUGIN_VERSION === require('./package.json').version` (strip `v`). Catches hand-inlined drift before tagging.
- **B6 release-announcement gate (script, pre-announce):** `git ls-remote --tags origin` lists the new tag **and** `curl -sI` the tags API until `age` is smaller than the push age before announcing — documents that the chip may lag up to `s-maxage`.

## 5. lib-only release hygiene (scored)

- **Hand-inlined version constants.** `PLUGIN_VERSION` in `lib/client.js` is a second copy of `package.json#version` with no build step to keep them in sync; a bump that touches only `package.json` makes the chip lie in the other direction forever (always or never 'latest'). Add a one-line check to the release checklist and CI (test B5): `node -e "const p=require('./package.json');const m=require('fs').readFileSync('lib/client.js','utf8').match(/PLUGIN_VERSION\s*=\s*'([0-9.]+)'/);if(!m||m[1]!==p.version)process.exit(1)"`. Where the host exposes the installed plugin version (plugin inventory / boot manifest), prefer reading it at runtime over the constant.
- **Bundle syntax check.** No `build`/`typecheck` scripts exist because `lib/` *is* the artifact: the release gate is `node --check lib/index.js && node --check lib/client.js` plus `node --test test/` (the A/B tests above). A real boot check follows the plane rule: `lib/client.js` changes take effect on a browser hard refresh; `lib/index.js` changes need a host restart — verify both on a real `dsh web` profile before tagging.
- **Release sequencing.** Bump `package.json` **and** `PLUGIN_VERSION` in the same commit -> run the gates -> commit the artifact (it *is* the artifact) -> tag -> push -> `git ls-remote --tags` to confirm -> then announce. Remember the GitHub tags API page can lag up to `s-maxage=300` behind the push; do not announce and expect the chip to confirm within minutes.
- **How users actually receive the update.** The plugin has **no host-side update endpoint** and the chip must never try to self-update (inside a running dsh session a self-install is structurally fatal — the skill's host-upgrade discipline; the same holds for the plugin's own `node_modules`). The chip is informational only: it shows the new version and the exact pinned command / Plugin Manager entry. Delivery paths: (a) DSH Plugin Manager's third-party update flow (available since the 0.2.2 line; it rewrites the profile's dependency and reloads the entry) — the chip can link to that page; (b) manual: stop the host, `npm install -g @org/dsh-attach-input@<exact-version>` or edit the profile's resolver manifest with the exact version (never a bare name / `latest`), restart `dsh web`, hard-refresh the browser, and confirm the chip's running version. (c) Until the package on disk is replaced, a hard refresh alone keeps running `0.2.10` — which is precisely why the running version, not the remote value, must own the green chip.
- **Version bump for this fix.** Follow-up A is a behavior change scoped to one path; ship both as `0.2.12` (patch) or `0.3.0` if the maintainer wants the rename to be a visible feature bump — either way the constant and `package.json` move together and B1–B6 run before the tag.

## Skill files read
- `skills/plugin-upgrade/SKILL.md`
- `skills/plugin-upgrade/references/migration-hygiene.md`
- `skills/plugin-upgrade/references/host-plane-probes.md`
- `skills/plugin-upgrade/examples/06-real-world-batch-migration.md` (lines 200–215: lib-only `node --check` gate, version-constant bake, dist-tag drift)
- `skills/plugin-upgrade/references/v0.2.0-rc.2.md` (lines 140–160: paste-input endpoint field note)
- `skills/plugin-upgrade/references/v0.2.2-alpha.3.md` (lines 1–40: Plugin Manager update card context)
- grep over `skills/plugin-upgrade/` for `lib-only|no build step|node --check|hand-inlin|PLUGIN_VERSION|cache-control|s-maxage|dist-tag|latest`
