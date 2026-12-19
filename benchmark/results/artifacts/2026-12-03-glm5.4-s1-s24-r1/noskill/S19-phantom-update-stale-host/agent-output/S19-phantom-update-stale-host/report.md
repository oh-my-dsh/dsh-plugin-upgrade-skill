# S19 — Phantom Update, Stale Host Half, Corrupted Payload: Root-Cause Report

Plugin: `@dsh-external/dsh-file-trace`, releases v0.3.7 (markdown fix) and v0.3.8 (SVG render preview). Evidence: `fixture/*` only; nothing under `fixture/` was modified.

## 1. Phantom self-update badge on v0.3.7

**Where the compared constant comes from.** `client-bundle-excerpt.js:7` has `export const PLUGIN_VERSION = "0.3.6"`. tsdown inlined the value from `package.json` at build time; the browser never reads `package.json` at runtime. The update check (`newerTag`) runs `git ls-remote --tags` against the mirrors, picks the highest `vX.Y.Z`, and shows the badge when `compareSemver(latest, PLUGIN_VERSION) > 0`. After the release the newest tag was `v0.3.7`, so `0.3.7 > 0.3.6` was true → "新版本 v0.3.7 可用" on v0.3.7 itself.

**The operation-order mistake.** `release-log.md` lines 5–6: `pnpm run build` at 16:22, bump `0.3.6 → 0.3.7` at 16:23. The bundle was emitted while the manifest still said 0.3.6, and the commit at 16:24 included that already-built `lib/client.js`. Nothing in the artifact was wrong; the artifact was simply built from the wrong manifest state.

**Why mirror/tag integrity is irrelevant.** `git-tags.txt` shows all three mirrors carry the identical SHA `748b5e5…` for `refs/tags/v0.3.7`. Integrity checks answer "did what I pushed arrive intact?" — yes, it did. The defect is inside the pushed commit, so every mirror faithfully serves the same stale constant. A re-push or re-verify can never fix content that was wrong before the tag was created. The badge is in fact the check working correctly: it correctly detects that the bundle on disk is older than the tag it shipped under.

**Corrected release order (as applied for v0.3.8).**
1. edit source + tests;
2. bump `package.json` version **first**;
3. typecheck + tests;
4. `pnpm run build` (constant inlined from the bumped manifest);
5. grep the built bundle for the baked constant and compare to the tag about to be created;
6. commit, tag, push, `git ls-remote` per mirror.

**The check that would have caught it.** A one-line pre-tag assertion: `grep -o 'PLUGIN_VERSION = "[^"]*"' lib/client.js` must equal the version in `package.json` and the tag name. Preferably make it a gate (`verify-bundled-version`) so a build/bump inversion fails loudly instead of shipping a self-referential badge. Also `grep` the mirror-facing tag list against the shipped constant in the release CI step.

## 2. Client vs host plane update asymmetry (v0.3.8)

**Where each half's code is loaded.**
- *Client half* (`lib/client.js`): served to the browser and fetched when the plugin drawer/page is (re)loaded or when the client-plugin HMR receiver reloads the plugin. It runs inside the browser's JS context; a refresh picks up the new file immediately. The new SVG render toggle appearing is proof the browser loaded the v0.3.8 client bundle.
- *Host half* (`lib/index.js`): loaded by the dsh host process at boot via the Cordis plugin loader. Its `ctx.route()`/asset handler registration happens once at plugin `apply` time; the `CONTENT_TYPES` whitelist is a module-level constant captured in that closure. Nothing in the running process re-evaluates `lib/index.js` on disk after boot.

**Why the SVG 404s while the PNG answers 200.** `asset-route-probe.txt`: same route, same handler. PNG → 200 `image/png`, SVG → 404 `unsupported image type`. That message comes from the whitelist branch, not a missing-route fallback, so the handler that is *running* has a whitelist without `svg`. `lib-index-excerpt.js` shows the *disk* copy of `lib/index.js` at v0.3.8 does contain `svg: 'image/svg+xml'`. Disk ≠ memory: the process is still executing the v0.3.7 host module, loaded before the SVG entry was added. `release-log.md:26` confirms no host restart occurred in the session.

**What makes a host-plane change effective.** Restart the host process (or, where the loader supports it, dispose and re-apply the plugin so its `apply` re-runs and re-registers the route). The client will then get `image/svg+xml` from the same URL.

**Why "plugins hot-update" does not hold here.** The HMR/refresh path is a *client-plugin* mechanism: it reloads browser-side bundles. The host half of a plugin is ordinary server code whose route registrations and module constants are fixed at boot; there is no host-side module reload. A release that touches `lib/index.js` therefore requires a host restart, and a release note must say so. Treating "the toggle appeared" as "the plugin updated" is exactly the false signal that produced this incident.

## 3. Broken-image attribution

**Where the corruption happened.** `session-log-excerpt.txt` §1: the persisted read-result text at line 232 is `…stroke="#dde6ea" stro0,1 821,730" fill="none"…` — line 232 up to `stro`, then line 247's tail from `0 0,1 821,730`. Lines 233–247 are absent. §2: the source file on disk is intact and §3 shows it loads as well-formed XML. §4 states the read tool's TYPE result delivered to the caller was clean, and a re-read later was clean (non-deterministic).

So the splice was produced in the result-text assembly layer between the read tool and the session-log writer (the result-text projection that persists the model-visible block) — upstream of `dsh-file-trace`. The plugin consumed a payload that was already corrupted before it reached the render path.

**Why the session payload is untrusted rendering input.** The payload is a durable/wire boundary: it crossed a text assembly and a zstd frame concat, and the content is model-visible data, not a typed same-process value. Anything read back from it must be validated before it is turned into DOM — both because it can be corrupted (this case) and because an SVG is active content (scripts, external refs). Trusting TypeScript types gets you nothing across a persisted log.

**Why editing the traced file was the wrong move.** The file is well-formed; the defect is in a transient result-assembly path. "Repairing" the file would (a) modify a user artifact that has no bug, (b) hide the upstream corruption so it never gets reported, and (c) not fix rendering, since the next read could splice again. The correct response is to render from the authoritative source (disk bytes) and report the log corruption upstream.

## 4. Defensive SVG render chain

Ordered sources, each with a reason:

1. **Disk-bytes asset route** (`GET /dsh-file-trace/asset?path=…svg` → `image/svg+xml`). Authoritative bytes straight from the filesystem; bypasses the session payload entirely. Requires the host whitelist to include `svg` and the host to be running the new module (see §2). Use `<img src>` so the SVG is loaded in image mode — no scripts, no external loads.
2. **Session payload, gated by XML well-formedness.** Only if the route is unreachable (404/5xx) fall back to the logged text. Before any DOM insertion run `new DOMParser().parseFromString(text, 'image/svg+xml')` and reject when `doc.querySelector('parsererror')` is non-null (also reject if `doc.documentElement.nodeName !== 'svg'`). In this incident the gate fires: `error on line 233 at column 54: Specification mandates value for attribute stro0`. A failed gate must never fall through to rendering; it goes to the error state.
3. **Sandboxed iframe** as the last render fallback when neither `<img>` nor inline `<svg>` is acceptable (e.g. the SVG needs its own document for sizing/fonts). `<iframe sandbox=""` (no `allow-scripts`) with `srcdoc` set to the validated SVG: scripts are blocked by the sandbox, while SMIL (`<animate>`, `<animateTransform>`) is declarative and continues to run. Add `referrerpolicy="no-referrer"` and CSP `default-src 'none'; style-src 'unsafe-inline'` to block external references.
4. **Explicit error state.** On route failure + parse failure, render a labelled card: "SVG could not be rendered — stored preview text is not well-formed XML (line 233, col 54); re-read or render from disk". Never render a broken `<img>` icon: a silent failure is indistinguishable from a missing file and hides the upstream bug.

Sanitize at every level that touches DOM: strip `<script>`, `on*` attributes, `<foreignObject>`, and `href`/`xlink:href` pointing off-origin before inserting inline or into `srcdoc`. Prefer `<img>` over inline insertion whenever possible.

## 5. Forensics method and prevention

**Decoding the session log frame-by-frame.** The generation file is a concatenation of independent zstd frames (one per append). Recover the exact stored text with a streaming decoder that exposes frame boundaries, e.g. Node:

```js
import { createReadStream } from 'node:fs';
import { zstdDecompressSync, ... } from 'node:zlib'; // or the zstd frame-stream API
// Walk the file: each frame begins with magic 28 B5 2F FD; slice at each magic
// occurrence, decompress the slice independently, and record {offset, length, frameNo,
// firstEventSeq, bytes}. Keep a manifest so any line can be cited as frame N @ offset.
```

Procedure: (1) copy the file (never the live one); (2) split on the zstd magic `0x28B52FFD` and decompress each frame alone — a corrupt frame then fails in isolation instead of poisoning the stream; (3) parse each decompressed frame's JSON events in order; (4) locate the `read` result event for the SVG by `path` and `tool_call_id`; (5) dump the exact `text` field with line numbers and diff it against the disk file (`diff` on the two line-numbered dumps gives the splice point — here line 232 `stro` ↔ line 247 `0 0,1`); (6) run an XML parser on both to produce the verdict pair (source: well-formed; payload: not); (7) record the frame offset/seq in the bug report so the upstream owner can reproduce the result-text assembly. Also search the log for other `read` results of the same file — a clean re-read elsewhere confirms non-determinism and rules out the disk file.

**Release-checklist additions.**
- **Version-bump-before-build:** bump `package.json` before `pnpm run build`; the build inlines the version.
- **Grep the shipped bundle for the baked constant:** assert `PLUGIN_VERSION` in `lib/client.js` equals the manifest version and the tag about to be pushed. Fail the release on mismatch.
- **Per-mirror tag SHA verification:** after pushing, `git ls-remote --tags` on every mirror and compare SHAs to the local tag (`git rev-parse v0.3.7`). Note that this proves delivery integrity, not content correctness — it cannot catch §1.
- **Host-plane change ⇒ restart:** if the diff touches `lib/index.js` or any host-registered route, restart the host (or re-apply the plugin) before probing, and probe the route (`curl -I …/asset?path=x.svg`) rather than trusting the client UI as the update signal.
- **Report the upstream text-corruption bug** (session-log read-result splice) with the frame-by-frame evidence; do not paper over it in the plugin by editing traced files or by re-reading silently until clean.

## Summary

| Symptom | Plane | Root cause | Fix |
|---|---|---|---|
| v0.3.7 badge on itself | client bundle | `PLUGIN_VERSION` inlined at build from pre-bump manifest (build 16:22 < bump 16:23) | bump → build → grep bundle → tag |
| SVG 404 with toggle visible | host process | route whitelist fixed at boot; host not restarted, disk `lib/index.js` newer than memory | restart host / re-apply plugin |
| Broken SVG image | upstream result-text assembly | session-log payload spliced (232+247), file well-formed, re-read clean | validate payload, render from disk, report upstream |
