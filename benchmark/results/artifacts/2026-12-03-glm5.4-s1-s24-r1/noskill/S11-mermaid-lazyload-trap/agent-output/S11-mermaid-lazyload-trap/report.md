# S11 · Mermaid Lazy-Load Trap — Root-cause report

Plugin: `@org/dsh-attach-input` v0.4.0 (lib-only bundle). Evidence: `chunk-route.ts`, `console-split-chunks.txt`, `console-403-windows.txt`, `ci-note.md`.

## 1. Incident 1 — split chunks: the entry chunk 200s, every sibling 404s

**What the evidence says.** `mermaid-chunk.js` is 8.1 kB and is served fine; the 404s are on `src-BfvxrPJe.js` and `pie-WAS4IAKB-CQHCQWMM.js`, and the `ls` note says those files "were NOT shipped". The 8.1 kB entry is not mermaid; it is a tiny façade of static `import` statements plus an export list that re-exports from the sibling files (Rollup/Vite emit this when an entry is split into shared chunks).

**Mechanism.** A dynamically imported chunk is not a self-contained unit. `import('./mermaid-chunk.js')` is a *graph* load: the browser fetches the entry chunk, parses it, and then resolves each of its static `import` specifiers *relative to the entry chunk's own URL* (`/dsh-attach-input/resources/src-BfvxrPJe.js`). Every one of those is a hard dependency of the module instantiation step — if any one returns non-2xx, the entire graph instantiation is rejected with `TypeError: Failed to fetch dynamically imported module`, *including* the entry chunk that did load. That is exactly why the console blames `mermaid-chunk.js` even though that request returned 200: the error is attached to the `import()` call site, not to the failing sub-request. `inlineDynamicImports` was not set, so the chunk graph was emitted and the publisher copied only the entry file.

**Build-side fix (pick one, both are valid):**

- *Single file (what attempt 2 did):* Rollup `output.inlineDynamicImports: true` (Vite: `build.rollupOptions.output.inlineDynamicImports`; for a library build `build.lib` with a single entry). The dynamic import becomes a lazily evaluated function inside the one chunk — no sibling requests, no URL-resolution problem. 7.2 MB is the price; acceptable with caching (see §3).
- *Keep splitting:* ship the **entire emitted chunk directory** (all 98 files, preserving hashed names) and serve it under the prefix the client chunk's own `import.meta.url` resolves to. Add a build gate that parses the entry chunk for `import"./…"` / `__vitePreload` dependencies and fails the package step if any referenced file is absent from the tarball.

Do not try to "fix" this in the route: the route only sees `mermaid-chunk.js` requested; the 404s came from the browser's follow-up requests for files that do not exist on disk.

## 2. Incident 2 — 403 on Windows, 200 on Linux

**Where the 403 comes from.** The route has two guards. The first (`abs.startsWith(LIB_DIR + sep)`) is purely lexical on paths built from `LIB_DIR`, so it always passes for `mermaid-chunk.js`. The 403 text is logged and `realpathSync` did **not** throw (otherwise 404), so the second guard fired: `file.startsWith(LIB_DIR + sep)` is false. The debug print shows why:

```
LIB_DIR   = "E:\\dsh\\profiles\\web\\node_modules\\@org\\dsh-attach-input\\lib"
realpath  = "e:\\dsh\\profiles\\web\\node_modules\\@org\\dsh-attach-input\\lib\\mermaid-chunk.js"
```

**Mechanism, per API and platform.**

- `fileURLToPath(new URL('.', import.meta.url))` is a pure string transform of the module URL; it does not canonicalise anything. On Windows the module URL's drive-letter case comes from how the Node process was launched / the path the host used to load the profile (`E:\\dsh\\` on the production host, per the debug print). Nothing reconciles that spelling with what the volume actually stores, so `LIB_DIR` can carry any casing.
- `fs.realpathSync` (libuv `uv_fs_realpath` → `GetFinalPathNameByHandleW`) returns the **canonical on-disk name**: NTFS is case-preserving, so the volume's stored case (`e:`) is what comes back regardless of how the caller spelled it. It is not "Windows is random"; it is a deterministic canonicalisation that the string guard never accounts for.
- `String.prototype.startsWith` is an ordinal (case-sensitive) comparison. `"e:\\dsh\\…".startsWith("E:\\dsh\\…\\")` is `false` → 403.
- On Linux (ext4, case-**sensitive**) there is no "other spelling" of the same file: `realpathSync` can only return the exact bytes that were used to open it, and Node's ESM loader already resolves the real path of the entry module (unless `--preserve-symlinks`), so `LIB_DIR` is already real and the ordinal comparison holds. That is why Linux CI is green — not because Linux is special, but because its filesystem makes the two spellings identical by construction. (Note the same guard would also 403 on Linux for a symlinked lib dir if the main module were loaded with `--preserve-symlinks`, e.g. pnpm layouts.)

The maintainer's laptop passed because that machine happened to launch with the on-disk casing; it was luck, not correctness.

## 3. Guard fix + serving requirement

**Fix direction — compare via `path.relative`, not `startsWith`.**

```ts
import { relative, isAbsolute } from 'node:path'

// canonicalise the root once; realpathSync(LIB_DIR) is cheap and cached by the OS
const LIB_REAL = realpathSync(LIB_DIR)          // on-disk casing on every platform
const contains = (file: string) => {
  const rel = relative(LIB_REAL, file)
  return rel !== '' && !rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel)
}
}
```

Why it is robust on both platforms: `path.win32.relative` lower-cases both operands before comparing (Node's implementation does `from.toLowerCase()`/`to.toLowerCase()` for the win32 separator flavour) and is drive-letter aware (`path.win32.relative('E:\\a', 'e:\\b')` is `..\\b`, not `b`), so the case mismatch is a non-issue; `path.posix.relative` keeps the exact byte semantics Linux needs. Both reject `..` escapes and absolute results (a different drive on Windows yields an absolute path, which the `isAbsolute` check catches). Canonicalising `LIB_DIR` with `realpathSync` first also fixes the symlinked-`node_modules` case on Linux. Keep the lexical pre-check (`normalize(join(...))`) as a cheap early reject for `%2e%2e` traversal; keep the realpath check for symlinks that point outside `lib/`. Apply the same `relative`-based containment to both checks so there is one comparison, not two.

Do **not** fix it by `toLowerCase()`-ing both strings: that silently accepts case collisions that are *distinct files* on Linux and still misses the symlink/root-canonicalisation issue.

**Other serving requirement: a JavaScript MIME type.** Module scripts (including those loaded via `import()`) are fetched with `mode: "cors"` and are subject to strict MIME checking: the response `Content-Type` must be a JavaScript MIME type (`text/javascript`, `application/javascript`, …). A generic static server that answers `text/plain` or `application/octet-stream` (common for unknown extensions or when the route is folded into a generic file handler) makes the browser refuse the module with `"Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of …"` — same user-visible symptom as the 403. The current route sets `application/javascript; charset=utf-8`; that must survive any refactor. Secondary but related: the chunk must be served at the URL the *client* chunk resolves (the prefix `/dsh-attach-input/resources` must equal what the client half's `import.meta.url` base yields), and a 7.2 MB chunk should carry `ETag`/`Cache-Control` so repeat loads revalidate rather than re-download.

## 4. Incident 3 — Ctrl+scroll resizes diagram AND pane font

**Why both fire.** `wheel` is a bubbling, cancelable event. The zoom modal registered its own `wheel` listener with `{ passive: false }` (it needs `preventDefault()` to stop the browser's page zoom), and the pane/host registered a Ctrl+wheel listener for font-size on an **ancestor** (or on `document`). Nothing in the modal handler stops propagation, so after the modal's listener runs on the inner target, the same event bubbles to the ancestor and the host's listener runs too. Registration order is irrelevant here — the ordering rule is target phase first, then ancestors from innermost to outermost (capture phase goes the other way) — so the modal handler does run first, but it never tells the outer handler that the gesture has been consumed.

**Ownership rule.** A gesture has exactly one owner: the innermost interactive surface that handles it. That owner must both `preventDefault()` *and* `stopPropagation()` (or `stopImmediatePropagation` if a sibling listener on the same node also wants it), so the event does not reach outer handlers. Dually, every *outer* gesture handler must bail out when `event.defaultPrevented` is true — the inner owner has already spoken. Concretely: in the modal's `onWheel`, call `e.preventDefault(); e.stopPropagation();` then apply the diagram zoom; in the pane's Ctrl+wheel font handler, `if (e.defaultPrevented) return`.

If the host listener is on `document` in the **capture** phase it runs *before* the modal's handler, and the `defaultPrevented` check cannot work; in that case the host must either move to the bubble phase or check `e.composedPath().some(el => el instanceof Element && el.closest('[data-gesture-owner="zoom-modal"]'))` and yield. Pick one convention and document it in the plugin's host API.

## 5. Regression tests that would have caught each incident

### Incident 1 — chunk graph completeness (build/package gate, runs on any OS)

- Build the plugin in CI, read the emitted entry chunk, extract every relative `import`/`import()` specifier (`/import\(?["']\.\/([^"']+)/g`) and every `__vitePreload([...])` dependency; assert each referenced file exists in the packaged `lib/` (the file list from `npm pack --dry-run --json`). Fails for attempt 1 because `src-BfvxrPJe.js` and `pie-*.js` are missing. If the design is "single file", additionally assert the build config has `inlineDynamicImports: true` and that `lib/` contains exactly one `.js` for the mermaid entry.
- Browser smoke (Playwright, against the host with the route mounted): load a page with one ```mermaid fence, collect `requestfailed`/`response` events, assert zero non-2xx under `/dsh-attach-input/resources/` and that the rendered SVG exists. Fails for attempt 1 with the two 404s.

### Incident 2 — containment guard (unit, OS-independent + one Windows matrix leg)

- Make the route's filesystem (`realpathSync`, `readFile`) and `LIB_DIR` injectable; stub `realpathSync` to return the path with a *different drive-letter case* (`LIB_DIR = 'E:\\dsh\\…\\lib'`, realpath → `'e:\\dsh\\…\\lib\\mermaid-chunk.js'`). Assert 200 + body. The current code fails this test on any OS, so it would have caught the Windows 403 in Linux CI.
- Same stub with realpath pointing **outside** lib (`'e:\\dsh\\…\\lib\\..\\..\\other.js'` real → `…\\other.js`) asserts 403; `GET /dsh-attach-input/resources/..%2F..%2Fpackage.json` asserts 403 (lexical check); `GET …/missing.js` asserts 404; `POST` asserts 405; `GET …/chunk.css` asserts 404 per the current extension filter.
- Symlink case: create `tmp/lib/link.js -> /etc/hosts` (or `C:\\Windows\\win.ini`) and assert 403; symlink `tmp/lib/inner.js -> tmp/lib/real.js` and assert 200 — proves the guard rejects escapes but not legitimate in-lib links.
- Windows CI leg: run the suite with the lib dir reached via a lowercase drive letter (`pushd e:\\... ; node`) and via a junction to it; both must serve 200.

### Incident 3 — gesture ownership (DOM/component test, jsdom or Playwright)

- Mount the zoom modal inside a fake pane that has a `wheel` Ctrl-handler recording calls and mutating a `fontSize` variable. Dispatch `new WheelEvent('wheel', { ctrlKey: true, deltaY: -100, bubbles: true, cancelable: true })` on the modal's surface. Assert: `dispatchEvent` returns `false` (default prevented), the modal's zoom scale changed exactly one step, the pane handler's call count is **0**, and `fontSize` is unchanged. Fails today with call count 1 and both sizes changed.
- The symmetric test on the pane alone (no modal mounted): Ctrl+wheel changes `fontSize` — proves the fix did not break the host feature.
- If the host listener is capture-phase on `document`: dispatch on the modal and assert the host handler observed `defaultPrevented === true` / the modal's `data-gesture-owner` in `composedPath()` and returned early.

### Incident 2 — MIME (route test)

- Assert the response header `content-type` matches `/^application\/javascript(;|$)/` for `.js` and `.mjs`; assert the test fetch uses `mode: 'cors'` credentials semantics the browser will use. Guards against a future refactor to a generic static handler returning `text/plain`.

## Summary of fixes

| Incident | Root cause | Fix |
|---|---|---|
| 1 | Dynamic-import chunk graph shipped partially; sibling `import`s 404 and fail the whole `import()` | `inlineDynamicImports: true` (single file) or ship + serve the whole chunk dir; build gate on referenced files |
| 2 | `import.meta.url` casing ≠ `realpathSync` on-disk casing on NTFS; ordinal `startsWith` | canonicalise root with `realpathSync`, contain via `path.relative` (not `..`, not absolute, not empty) |
| 3 | Modal `wheel` handler does not stop propagation; pane handler ignores `defaultPrevented` | single-owner rule: inner handler `preventDefault()+stopPropagation()`; outer handlers bail on `defaultPrevented` |