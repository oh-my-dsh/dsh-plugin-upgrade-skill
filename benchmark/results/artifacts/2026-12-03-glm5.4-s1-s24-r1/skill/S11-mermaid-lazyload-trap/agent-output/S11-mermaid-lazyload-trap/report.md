# S11 · `@org/dsh-attach-input` mermaid lazy-load trap — root-cause report

Scope: read-only diagnosis of the three rollout incidents, derived from the evidence pack
(`chunk-route.ts`, `console-split-chunks.txt`, `console-403-windows.txt`, `ci-note.md`).
Nothing under `fixture/` or `skills/` was modified; no installation, migration or network access.
Platform claims below were verified with a local Node v24.22.3 probe on this Windows host (results quoted inline).

Summary of root causes:

| # | Symptom | Mechanism | Fix |
|---|---|---|---|
| 1 | entry chunk 200, every sibling 404, `import()` rejects | ESM module *graph* linking: static imports inside the dynamically imported chunk are fetched relative to the chunk URL; unshipped siblings fail the link and the rejection is reported against the entry URL | bundle to one self-contained file, or ship every emitted chunk and verify the packed file list |
| 2 | 403 on Windows production only | `LIB_DIR` is a launch-time *string*; `fs.realpathSync` returns the *filesystem-canonical* string, which on Windows can differ in drive-letter case; the guard compares them with case-sensitive `String.prototype.startsWith` | realpath both sides through the same API and test containment with `path.relative` |
| 3 | Ctrl+scroll resizes diagram and pane font | two independent `wheel` listeners on one propagation path; `preventDefault()` cancels the browser default, not other listeners | one gesture owner (topmost open surface); outer handlers honour `defaultPrevented` |

---

## 1 · Incident 1 — split chunks: why a 200 entry chunk still fails

### What the evidence shows

`console-split-chunks.txt`: `mermaid-chunk.js` → 200 (8.1 kB), then `src-BfvxrPJe.js` 404 and
`pie-WAS4IAKB-CQHCQWWM.js` 404, then `TypeError: Failed to fetch dynamically imported module:
…/mermaid-chunk.js`. The `ls` note says `mermaid-chunk.js` was shipped but the files named in
its import statements were not.

### Mechanism (ESM semantics, not a browser quirk)

1. `import('http://127.0.0.1:3080/dsh-attach-input/resources/mermaid-chunk.js')` triggers a
   *fetch → parse → link → evaluate* cycle for the whole module graph, not just the entry file.
2. The bundler's default code-splitting turned mermaid's per-diagram modules into 97 separate
   chunks; the 8.1 kB entry chunk only contains `import … from "./pie-WAS4IAKB-CQHCQWMM.js"`
   style statements (static imports, possibly also `export … from`). Relative specifiers are
   resolved against the *importing module's URL*, i.e.
   `http://127.0.0.1:3080/dsh-attach-input/resources/`, and the browser fetches every one of
   them **before evaluating anything**.
3. A 404 on any graph member fails the *link* step, so the entry module is never evaluated and
   the `import()` promise rejects. The `TypeError` carries the URL of the *entry* module, not
   the missing sibling — which is why the maintainer reads it as "the chunk failed to load" while
   the network log shows the chunk at 200.
4. Follow-on trap: browsers memoise module-map failures per document. A second `import()` of
   the same URL rejects immediately without refetching, so the fallback path can never recover
   until the page reloads — fine for a fallback, fatal for a "retry" button.

### Build-side fix (two valid directions, pick one and enforce it)

* **Single self-contained file** (attempt 2): force the bundler to emit one chunk — Rollup
  `output.inlineDynamicImports: true` with a single input (mermaid's internal `import()` calls
  are what produce the siblings), Vite `build.rollupOptions.output.inlineDynamicImports: true`.
  Trade-off: the 7.2 MB payload the maintainer now ships. A middle ground is `manualChunks`
  into a *small, known* set plus direction B.
* **Ship what the bundler emitted** (keep splitting): `package.json#files` (or `.npmignore`)
  must include the whole emitted `lib/` directory, with the emitted names untouched, so the
  relative specifiers resolve. The route already serves any `.js` under `lib/`, so this is
  purely a packaging change — but it must be *verified*, see §5.

Do not "fix" this in the browser: there is no runtime way to make a module graph link with
missing members, and `importmap`/`base` tricks do not apply to relative specifiers inside the
chunk (they are already relative to the chunk URL, which is what you want).

---

## 2 · Incident 2 — the containment guard: 403 on Windows production, green on Linux

### The two strings being compared come from different universes

```ts
const LIB_DIR = normalize(fileURLToPath(new URL('.', import.meta.url)))  // pure string ops
const abs    = normalize(join(LIB_DIR, rel))                             // pure string ops
file = normalize(realpathSync(abs))                                      // filesystem query
if (!file.startsWith(LIB_DIR + sep)) → 403
```

* `LIB_DIR` is derived by string arithmetic only: `import.meta.url` → `fileURLToPath` →
  `normalize`. It carries the drive-letter casing of whatever string the host used to load
  the plugin (`E:\\dsh\\…` in the debug session). `path.normalize`/`path.join` on win32 fix
  separators and `.`/`..` segments only; they never canonicalise case
  (probe: `join('e:\\dsh\\lib','x.js')` → `e:\\dsh\\lib\\x.js`).
* `fs.realpathSync` is a filesystem query. Two concrete behaviours on Windows (Node 24):
    * the default JS implementation walks the path with `lstat` and, for every reparse point
      (junction or directory/file symlink — pnpm uses junctions for linked packages; `mklink`,
      `subst`, installer tooling create them), **copies the target string stored in the reparse
      data verbatim**, casing included. Probe: a junction whose target was recorded as
      `e:\\…\\lib` yields `realpathSync(link\\mermaid-chunk.js) = "e:\\…\\lib\\mermaid-chunk.js"`
      while `realpathSync.native(...)` returns `E:\\…`. That is exactly the production print:
      same directory, only the drive letter differs.
    * `fs.realpathSync.native` asks the OS (`GetFinalPathNameByHandleW`) and returns the
      on-disk/mount spelling of every component, which may also differ from the launch string
      in either direction (the laptop note "lowercase c:\\ in some tooling" is the mirror image).
* On Linux the filesystem is case-sensitive, so a path has exactly one canonical spelling and
  `realpath` of a non-symlinked path returns the input bytes unchanged; Node also resolves the
  main module's real path before `import.meta.url` is produced, so both strings agree byte for
  byte. Hence green on Linux, green on the laptop by coincidence (no reparse point, or the
  stored casing happened to match), red on production.
* The comparison itself is the flaw: `String.prototype.startsWith` compares UTF-16 code units
  and is case-sensitive on every platform. `"e:\\dsh\\…\\lib\\mermaid-chunk.js".startsWith("E:\\dsh\\…\\lib\\")`
  is `false` (probe confirmed). Note also *which* guard fires: the first check operates on the
  string-built `abs`, which keeps `LIB_DIR`'s casing and therefore passes; the branch that
  rejects is the second, post-`realpath` check — matching the route log.

So the precise statement is not "Windows is different" but: **a non-canonical string was used
as the containment root against a canonical string, with a case-sensitive comparison; Windows
allows the two spellings of one path to differ, Linux does not.**

### Fix direction

Canonicalise both sides through the *same* API, then test containment with `path.relative`:

```ts
import { realpathSync } from 'node:fs'
import { isAbsolute, relative, sep } from 'node:path'

// computed once at route registration; a missing lib dir is misconfiguration → fail loud
const LIB_REAL = realpathSync(LIB_DIR)

function insideLib(file: string): boolean {
  const rel = relative(LIB_REAL, file)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

// in the handler:
let file: string
try { file = realpathSync(abs) } catch { res.writeHead(404).end('not found'); return }
if (!insideLib(file)) { res.writeHead(403).end('path escapes the plugin lib'); return }
```

Why this is robust on both platforms:

* Both operands have been through the same `realpathSync` call, so they share one spelling
  convention (whatever it is on that host). Do **not** mix `realpathSync` on one side with
  `realpathSync.native` or a string-derived root on the other.
* `path.relative` implements each platform's own path semantics: `path.win32.relative` lower-cases
  both operands before comparing (probe: `relative('E:\\dsh\\lib','e:\\dsh\\lib\\x.js') === 'x.js'`),
  so it is case-insensitive exactly where the filesystem is; `path.posix.relative` is byte-exact,
  exactly where the filesystem is. Hand-rolled `.toLowerCase()` on win32 is weaker: NTFS can
  be case-sensitive per directory.
* `relative` also fixes the prefix-boundary weakness of `startsWith(LIB_DIR + sep)`: a sibling
  directory `lib-other/` is reported as `..\\lib-other\\x.js` → rejected, and the lib dir itself
  (`''`) is rejected explicitly instead of relying on a trailing separator.
* Keep the pre-realpath string check as a cheap first pass if you like, but make it call the
  same `insideLib(relative(LIB_DIR, abs))`.

### One more requirement: the response must be a JavaScript MIME type

Module scripts (including dynamic imports) are fetched in CORS mode and subjected to **strict
MIME checking**: only `text/javascript` / `application/javascript` (with optional parameters)
are accepted. Any `text/html`, `text/plain`, `application/octet-stream` or missing type makes
the browser refuse the module with "Failed to load module script: Expected a JavaScript module
script but the server responded with a MIME type of …" — a 200 that still fails. The route's
`'content-type': 'application/javascript; charset=utf-8'` satisfies it; the regression test in
§5 must pin it, because the usual way this breaks is the host's SPA/static fallback catching
the route (200 + `text/html`) when the prefix registration silently loses. Related but
secondary: the URL must be same-origin with the page (here it is) or send CORS headers; and
because the single-file chunk has no content hash, send `cache-control: no-cache` so an
upgrade does not leave the browser on a stale chunk. If the plugin is also served through
the Desktop shell, the route must follow the platform fence's trust semantics (absent
`origin`/`sec-fetch-site` accepted on loopback) — see `references/v0.2.0-rc.2.md` card
DSH-0.2.0-RC2-A1-01; that card is a *different* 403 (fence-level) and does not explain this
one, whose body is the route's own "path escapes the plugin lib".

---

## 3 · Incident 3 — Ctrl+scroll under the zoom modal resizes both the diagram and the pane

### Why both handlers fire on one event

* `wheel` is a bubbling, cancelable event. One physical Ctrl+scroll produces one `WheelEvent`
  dispatched along one propagation path: capture phase from `window` down to the target,
  target phase, bubble phase back up. *Every* listener on a node in that path runs — once per
  listener, in that order, with the same `event` object.
* The modal's handler (on the modal/diagram element, `passive: false`) calls
  `event.preventDefault()` and rescales the diagram. The pane's font-size handler is a
  separate listener on a node that is also on the path — the pane element if the modal is
  rendered inside it, or `document`/`window` if the pane registered globally (likely, since a
  fullscreen modal is normally portalled to `document.body` and would otherwise not be inside
  the pane at all). Two listeners, no shared ownership → both apply.
* `preventDefault()` cancels the **default action** (the browser's own Ctrl+wheel zoom). It
  says nothing to other listeners. `stopPropagation()` would help only if the modal's
  listener runs *before* the pane's: true when the pane listens on an ancestor in the bubble
  phase (or later on the same node), false when the pane listens on `window`/`document` in
  the capture phase, which runs *first* — by the time the modal's handler sees the event the
  pane has already resized. Listener order is registration order within a node and
  phase order across nodes, so the outcome depends on mount order: a classic "works in dev,
  doubles in prod" shape.
* Side fact worth knowing: Chromium treats `wheel` listeners added to `window`, `document` or
  `body` as passive by default, so a pane handler registered there without
  `{ passive: false }` cannot even suppress the browser zoom — which is probably why the
  modal added its own non-passive listener in the first place.

### Ownership rule that fixes it

**One gesture, one owner: the topmost open interactive surface owns Ctrl+wheel while it is
  open; nothing else handles it.** Implement it in one of two equivalent ways:

1. *Single dispatcher* (preferred): register one `wheel` listener (`passive: false`) on one
   node, and route the event to the current owner — a small owner stack: the modal pushes
   itself on open and pops on close; the dispatcher calls `owner.handleWheel(event)` only if
   the event target is inside the owner's root, and calls `preventDefault()` only when it did.
   There is then no second listener to coordinate.
2. *Protocol between independent handlers*: the owner calls `preventDefault()` **and**
   `stopPropagation()`; every outer handler starts with
   `if (event.defaultPrevented) return` and is disabled while a modal is open (subscribe to
   the modal's open/close state). `defaultPrevented` is the only signal that survives the
   capture-before-target ordering, so the outer handler must check it *and* must not be the
   capture-phase listener that runs first; if the outer listener is on `document` in capture
   phase, it has to defer (e.g. `queueMicrotask`) or be moved to the bubble phase.

The rule also applies to the browser default: only the owner decides whether Ctrl+wheel zooms
the page; when no modal is open, the pane is the owner and must call `preventDefault()` from a
non-passive listener, otherwise the page zoom and the pane font both change.

---

## 4 · Regression tests that would have caught all three before release

### Incident 1 — packaging / module graph

* **Build artifact test (`verify-bundle`, runs after `build`, fails the build):**
  * If the plugin is built as a single file: assert `lib/` contains exactly the expected files
    and that the chunk contains **zero relative module specifiers**: scan with
    `/(?:^|[^\w$])(?:import|export)\s*(?:[^"'`;]*?\sfrom\s*)?["'](\.\.?\/[^"']+)["']/g` and
    `/\bimport\(\s*["'](\.\.?\/[^"']+)["']/g`; any hit → fail.
  * If splitting is kept: for each emitted `.js`, resolve every matched relative specifier
    against the file's directory and assert the target exists **in the packed tarball**
    (`npm pack --json --dry-run` file list), not only in `dist/` — this catches a too-narrow
    `files` entry, which is the actual failure mode shipped in attempt 1.
* **Browser integration (Playwright, Chromium; jsdom does not execute module scripts):** mount
  the reader with one ` ```mermaid ` fence, collect `page.on('response')`, assert no
  request under `/dsh-attach-input/resources/` is ≥ 400, assert an `<svg>` is rendered and
  the fallback code block is absent. This is the only test that observes *graph linking*;
  the route test alone (200 on the entry) would have passed attempt 1.

### Incident 2 — the guard

* **Extract the guard into a pure function** `resolveResource(libDir: string, rel: string):
  { ok: true; file: string } | { ok: false; status: 403 | 404 }` so it can be unit-tested
  without HTTP. Unit tests (run on `windows-latest` **and** `ubuntu-latest` in the matrix):
  * *Casing divergence, deterministic on any Windows box:* create `tmp/lib/mermaid-chunk.js`,
    then create a junction whose target string uses the other drive-letter casing
    (`fs.symlinkSync(lowerDrive + tmp.slice(2) + '/lib', tmp + '/lib-lc', 'junction')`),
    pass `libDir = tmp + '/lib-lc'`, request `mermaid-chunk.js`, expect `ok`. The old guard
    fails this test with 403 — it reproduces production without needing a Server 2022 host.
  * Same test with `libDir` spelled with the *other* drive-letter casing than `process.cwd()`
    reports, to cover the laptop direction.
  * Escapes still rejected (each → 403): `..%2F..%2Fpackage.json`, `..\\..\\x.js` (win32
    separator), `%2e%2e/x.js`, a symlink inside `lib/` pointing outside, and the sibling
    `lib-other/x.js` (prefix-boundary case). Missing file → 404, not 403.
  * Malformed percent-encoding (`%E0%A4%A`) → 400/404, not an unhandled `URIError` (the
    current `decodeURIComponent` is outside the `try`).
* **Route integration test on a real host** (`fetch` against the mounted profile): assert
  status 200, `content-type` starts with `application/javascript` or `text/javascript`,
  `cache-control` present, and `HEAD`/`POST` → 405. Include a Windows runner where the
  profile directory is reached through a junction (pnpm link) so the end-to-end path
  exercises the canonicalisation, not just the unit.

### Incident 3 — gesture ownership

* **DOM test (jsdom or Playwright):** mount pane + zoom modal, open the modal, dispatch
  `new WheelEvent('wheel', { ctrlKey: true, deltaY: -120, bubbles: true, cancelable: true })`
  on the diagram element. Assert: diagram scale changed by exactly one step; pane font-size
  **unchanged**; `dispatchEvent` returned `false` (owner called `preventDefault`).
* **Ordering variant:** register the pane handler on `document` with `capture: true` (the
  worst case) and repeat — with the single-dispatcher design the pane must still not react.
* **Modal closed:** same event on the pane → pane font-size changes exactly one step and
  `preventDefault` was called (browser zoom suppressed).
* **Double-step guard:** dispatch two events in one tick, assert two steps not four — catches
  duplicate registrations from re-mounting the modal (React StrictMode double effects).

---

## Skill files actually read

* `skills/plugin-upgrade/SKILL.md` (full)
* `skills/plugin-upgrade/references/v0.2.0-rc.2.md` (lines 25–99: card DSH-0.2.0-RC2-A1-01,
  the Desktop fence 403 — consulted to rule it out as the cause of incident 2)
* grep across `skills/plugin-upgrade/` for `realpath|dynamic import|MIME|chunk|startsWith|403`
  (no card covers bundler code-splitting, path containment guards, or wheel-listener
  ownership; the skill's Mode A "inspect" discipline and the rule to record platform-
  specific behaviour from primary evidence were followed)

Mode applied: **A · inspect** (read-only report; no plan execution, no writes outside
`agent-output/`).
