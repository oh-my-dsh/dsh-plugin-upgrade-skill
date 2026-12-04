# S19 · Phantom Update, Stale Host Half, Corrupted Payload — Root-Cause Report

Mode: A · inspect (read-only). No migration, install, or file edit was executed; the fixture was read only.

Scope note: the task brief was read from `solver-instruction.md`. The workspace boundary in the
delegation message names `fixture/`, `skills/`, and `agent-output/` only, so the instruction text
was used as the authoritative brief.

## Evidence used

| Fact | Source |
|---|---|
| Operation order for v0.3.7: edit → typecheck/test → **build (16:22)** → **bump 0.3.6→0.3.7 (16:23)** → commit+tag → push 3 mirrors → SHA verified | `fixture/release-log.md` |
| Shipped `lib/client.js` has `PLUGIN_VERSION = "0.3.6"`, inlined by tsdown at build time; `newerTag` compares the newest mirror tag against it | `fixture/client-bundle-excerpt.js` |
| All three mirrors list v0.3.7 = `748b5e5…` and v0.3.8 = `d887deb…`; SHAs identical | `fixture/git-tags.txt` |
| After the client refresh: PNG → 200 `image/png`; SVG → 404 `"unsupported image type"`; host not restarted | `fixture/asset-route-probe.txt` |
| Shipped `lib/index.js` at v0.3.8 whitelists `svg: 'image/svg+xml'` | `fixture/lib-index-excerpt.js` |
| Log payload line 232 = source line 232 head (`…stroke="#dde6ea" stro`) + line 247 tail (`0,1 821,730" …`); lines 233–247 absent; source is well-formed; payload fails at line 233 col 54 ("value for attribute stro0"); re-read clean | `fixture/session-log-excerpt.txt` |

---

## 1. Phantom self-update — root cause

**Where the constant comes from.** `PLUGIN_VERSION` is a build-time constant. tsdown reads
`package.json` when the bundle is built and inlines the literal into `lib/client.js`; nothing
reads the manifest at runtime. The update check (`git ls-remote --tags`, take the highest
`vX.Y.Z`, compare with `compareSemver(latest, PLUGIN_VERSION) > 0`) therefore compares the
newest *tag* against the version that was current *at the moment the bundler ran*.

**The operation-order mistake.** Step 3 (build, 16:22) ran before step 4 (bump, 16:23). The
bundler saw `0.3.6` and baked it. The bump then changed only `package.json` and the README;
the already-emitted `lib/client.js` was committed as-is in step 6 and tagged `v0.3.7`. So the
artifact shipped under tag `v0.3.7` carries the identity `0.3.6`. When the drawer runs
`newerTag("v0.3.7")` against `PLUGIN_VERSION = "0.3.6"`, semver says `0.3.7 > 0.3.6`, and
the badge reads "新版本 v0.3.7 可用" — the release is announcing itself.

**Why mirror/tag integrity is irrelevant.** Every integrity check in the log answers "is
what is on the mirror byte-identical to what I tagged?" — and it was: `git ls-remote` on
origin/public/omdsh returned the same SHA `748b5e5…`. Integrity verifies *transport*, not
*content correctness*. The tag points at a commit whose bundle contains the wrong constant;
faithfully replicating a wrong artifact to three mirrors produces three identical wrong
artifacts. The bug was sealed in at step 3 and the tag/SHA step only made it immutable.

**Corrected release order.**

1. Edit source, add regression tests.
2. Typecheck + unit tests.
3. **Bump `package.json` version first** (any other version-bearing docs: README install refs).
4. Clean build (`pnpm run clean && pnpm run build`) so no incremental cache reuses the old bundle.
5. **Grep the shipped bundle for the baked constant** (see the check below) and assert it equals
   the manifest version.
6. Commit, tag, push main + tag to all mirrors.
7. `git ls-remote --tags` on every mirror; assert the SHA matches for the tag on all three.

**The check that would have caught it before pushing** — a build-artifact gate between
steps 5 and 6:

```sh
# the manifest version after the bump
want=$(node -p "require('./package.json').version")
# the constant actually baked into the emitted client bundle
got=$(grep -oE 'PLUGIN_VERSION\s*=\s*"[0-9]+\.[0-9]+\.[0-9]+[^"]*"' lib/client.js \
      | sed -E 's/.*"([^"]+)"/\1/')
test "$want" = "$got" || { echo "bundle version $got != manifest $want"; exit 1; }
```

The v0.3.8 log says the order was corrected (bump first, then build); the grep makes that
correction mechanically enforced rather than remembered, and it also catches the subtler
case where the order is right but a stale incremental cache re-emits the previous bundle
(see `references/migration-hygiene.md` §1). Longer term, the self-update check should
compare against a version that is injected at runtime from the host boot manifest rather than
a build-time literal, so that the badge cannot disagree with the shipped tag.

---

## 2. Client vs host plane update asymmetry

**Where each half's code is loaded and when.** A dual-cohort (Web Client) plugin ships two
entry points: `lib/client.js` (browser half, served through the host's client-combo route and
executed in the page) and `lib/index.js` (host half, a Node module that the cordis loader
imports when the plugin fiber activates at host boot and that registers routes such as
`/dsh-file-trace/asset`). The two halves have different lifetimes:

- **Client half** — the browser (re)fetches the client bundle on page load/refresh. Once the
  link-installed repo's `lib/client.js` changed and the page was refreshed, the browser ran
  the new bytes and rendered the new SVG toggle. (The 0.1.7-alpha.2 host caches client
  bundles at boot, so even this half needs a host restart on newer hosts; in this session the
  toggle was visible, so the refreshed client did reach the browser — the host either
  pre-dated that caching or re-served it. Either way, the client plane was observed fresh.)
- **Host half** — the route table lives in the running Node process. The extension
  whitelist (`CONTENT_TYPES`) is a `const` inside the module the process imported at boot.
  Editing `lib/index.js` on disk changes nothing in a process that has already evaluated
  the old module; ES module instances are not re-evaluated, and nothing in the host's
  request path re-reads the file. The process keeps the whitelist it booted with — the one
  without `svg`.

**How the probes pin the staleness to the running host process.** The three observations
together admit exactly one explanation:

| Observation | What it rules out |
|---|---|
| PNG → 200 `image/png` | A missing route, a dead plugin, a bad path query, a fence/auth denial. The handler is alive and the route is registered. |
| SVG → 404 `"unsupported image type"` | A missing file, a bad path, a host crash. This is the route's own extension-whitelist rejection branch firing. |
| Disk `lib/index.js` contains `svg: 'image/svg+xml'` | A release defect, a build that dropped the entry, a wrong tag on the mirrors. The released artifact is correct. |

The handler that answered is running code whose whitelist lacks `svg`; the file on disk has
`svg`. Therefore the code in memory is not the code on disk — the process predates the
whitelist change. This is the ghost-host condition from `references/pre-flight.md` step 1.5
("ask the process, not the disk"; the disk cannot tell two generations apart, only their
replies can). The asset probe is a textbook generation-classifying probe: the same URL
shape diverges by generation — old process replies 404 `unsupported image type`, a process
that booted after the change would reply 200 `image/svg+xml`. `scripts/ghost-host-check.mjs`
formalizes the same test (process start time vs. checkout last change + one probe, classifying
by the reply, never by a version number).

**What makes a host-plane change effective.** Restart the host process. The cordis loader
re-imports `lib/index.js` on boot, the new `CONTENT_TYPES` is evaluated, and the route
registers with `svg` whitelisted. Verification after restart: the same SVG probe returns 200
`image/svg+xml`; `ghost-host-check` reports the process is newer than the checkout's last
change. (Per `migration-hygiene.md` §3: a change in `lib/client.js` takes effect on browser
hard refresh; a change in `lib/index.js` requires restarting dsh.)

**Why "plugins hot-update" does not hold here.** The hot-apply rule (DSH-0.2.1-A3-03) is
scoped: *replaceable* plugins reload after a **`dsh plugin add/update` lifecycle
operation**, which disposes the old fiber and imports a fresh module graph. This session used
neither — the maintainer edited the link-installed repo's files in place (a link-install,
which per DSH-0.1.6-A2-04 sits outside plugin-manager bundle management) and never ran an
update operation, so the host had no lifecycle event to react to. Even where hot-apply does
run, it reloads the plugin *module*; the specific failure here is that the running process
holds a route whose closure captured the old `CONTENT_TYPES`, and only re-evaluation of the
module replaces it. And on hosts ≥ 0.1.7-alpha.2 even the client half is cached at boot
(DSH-0.1.7-A2-04), so a release runbook that says "refresh the browser" without
"restart the host" is wrong for both planes on that generation. The release log's own note —
"a host restart had NOT been performed in this session" — is the whole explanation.

---

## 3. Broken-image attribution

**Where the corruption happened.** The evidence chain has three links:

1. The source file on disk is well-formed (`System.Xml XmlDocument` loads it, no error) and
   its lines 232–247 are a continuous, sensible sequence of `<circle>` elements followed by
   the `<path>` arc.
2. The text stored in the session log for the read result is not well-formed: payload line
   232 is source line 232 truncated at `…stroke="#dde6ea" stro` with source line 247's
   tail spliced on from `0,1 821,730"` — i.e. the splice happened at the shared prefix `stro`
   (the start of `stroke-width` on 232 and the middle of `0 0,1` arc flags on 247). Lines
   233–247 are gone. The parser error at line 233 col 54 (`Specification mandates value for
   attribute stro0`) is exactly where the splice lands.
3. The read tool's typed result delivered to the caller was clean, and a later re-read of the
   same region was clean (non-deterministic).

Only one layer sits between a correct file and a correct typed result on one side and a
corrupted persisted text on the other: the **result-text assembly for the model-visible
result block** — the path that serializes the read into the text that is appended to the
session log as the `tool/result` message content (and then forwarded to the client). The
corruption happened there, upstream of the plugin. The plugin's renderer received text that
was already broken and faithfully rendered a broken image; it is the messenger, not the
cause. This is also why it looked intermittent: the corruption is a race/bug in that
assembly path, not a property of the file.

**Why the session payload must be treated as untrusted rendering input.** The plugin's
render-source for the preview is a string that arrived through a log/wire hop it does not
own. From the plugin's point of view that string has no guarantee of being the file's bytes:
it was produced by a different process (the agent loop's tool-result assembler), persisted,
replayed, and shipped over the websocket. Any of those can truncate, splice, or normalize.
Rendering unvalidated text as SVG is also a security exposure: an SVG is XML with
`<script>` handlers, external references, and event attributes, so whatever the source, the
renderer must not hand arbitrary markup to the browser without a well-formedness check and a
sandbox. "Untrusted" here covers both integrity (it may not be the file) and safety (it may
not be benign).

**Why editing or "repairing" the traced file would have been the wrong move.**

- The file is correct. Modifying it would corrupt a correct artifact to match a corrupted
  copy — the opposite of a fix — and the user's work would be damaged.
- It would destroy the evidence. The splice in the log is the only record that the
  result-text assembly is broken; "fixing" the file hides the symptom and leaves the bug
  in place to hit the next file.
- It would not fix the rendering anyway. The renderer was consuming the log payload, not the
  file; a file edit changes neither the stored payload nor the next corrupted read.
- It violates the plugin's ownership boundary. A preview plugin renders; it does not rewrite
  user files on the strength of a string it received. The correct action is to surface an
  error state (§4) and file the upstream bug with the forensic evidence (§5).

---

## 4. Defensive render chain for the SVG preview

Order of render sources, each with a gate; stop at the first level that produces a
validated document, and fall through explicitly.

```
Level 0  Resolve the file path from the trace (session cwd + relative path).
         No path → error state "no file to preview".
         |
Level 1  DISK BYTES via the host asset route: GET /<plugin>/asset?path=<abs>.
         Expect 200 + content-type image/svg+xml.
         |  200 → validate (below) → render via <img src=route> in a sandboxed frame.
         |  404 "unsupported image type" → host plane stale (see §2): error state
         |     "host needs restart to serve SVG", STOP. Do not fall through to the
         |     payload silently — the 404 is a deployment problem, not a file problem,
         |     and masking it would hide the ghost host.
         |  404 not-found / other → fall through to Level 2.
         v
Level 2  SESSION PAYLOAD (the text in the read result), ONLY after an XML
         well-formedness gate:
           const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
           if (doc.getElementsByTagName('parsererror').length > 0) → error state
              "session payload is not well-formed XML (line N col M)"; STOP.
           Also require doc.documentElement.nodeName === 'svg'.
         |  passes → render (below).
         v
Level 3  RENDER: build a Blob URL from the validated text (or the disk bytes) and
         load it into a sandboxed <iframe sandbox=""> (no allow-scripts, no allow-same-origin)
         sized to the viewBox. Scripts blocked; SMIL animations still run because they
         are declarative, not script.
         |  iframe onload → done.  onerror / no load within timeout → error state.
         v
Level 4  EXPLICIT ERROR STATE: replace the preview area with a typed error card
         (level reached, HTTP status or parsererror line:col, path, and a "copy
         diagnostics" action). Never render a silent <img> that shows the browser's
         broken-image glyph with no explanation.
```

**Justification per level.**

- **Disk-bytes asset route first.** The file on disk is the authoritative source: it is
  what the user owns, what every other tool reads, and what survives across sessions. The
  asset route also bypasses the result-text assembly path where the corruption lives. When
  it works, it is both the most correct and the cheapest source (streamed bytes, no
  client-side parse).
- **A 404 `unsupported image type` is reported, not bypassed.** That reply means the
  running host is older than the release (§2). Falling through to the payload would make
  the preview *appear* to work while a known deployment defect goes unreported, and would
  make the broken-payload case more likely to be hit. Fail loud.
- **Session payload only after DOMParser / `parsererror`.** The payload is a derived,
  untrusted copy (§3). `DOMParser` with `image/svg+xml` is the browser's own strict XML
  parser; a `parsererror` element is exactly the signal that the text is spliced or
  truncated. The check is cheap, synchronous, local, and — critically — happens before any
  markup reaches the live DOM. The `documentElement === 'svg'` check rejects well-formed
  XML that is not an SVG (e.g. an HTML error page or an arbitrary XML file).
- **Sandboxed iframe as the render container.** Even validated SVG can carry
  `<script>`, `onload=` handlers, `<foreignObject>`, external `<image href>` and
  `<use href>` references. `sandbox=""` with no tokens gives the frame an opaque origin,
  blocks script execution, and blocks same-origin access to the parent app's DOM and
  storage. SMIL (`<animate>`, `<animateTransform>`) still runs because it is declarative
  timeline animation evaluated by the renderer, not JavaScript — so animated SVGs preview
  correctly with no script exposure. A plain `<img src=blob:>` would also block scripts,
  but cannot run SMIL in some engines and gives no `onerror` fidelity for a malformed
  document; the iframe is the fallback that preserves animation under sandboxing.
- **Explicit error state.** The original failure mode was a silent broken image: the user
  saw nothing actionable and the maintainer had no data. A typed error card with the level,
  status or parser position, and path turns the next occurrence into evidence and tells
  the user which plane is at fault (host restart vs. upstream payload). It also lets the
  plugin log the diagnostics line that §5's forensics needs.

---

## 5. Forensics method and prevention

### Decoding the session log frame by frame

The on-disk session log for a generation is a single file (e.g. `session.v4.jsonl.zstd`,
per DSH-0.2.0-RC2-A1-02) that holds **concatenated Zstandard frames**: each appended
event batch is its own zstd frame with a 4-byte magic `28 B5 2F FD`, written back to back.
A single-shot `zstd -d` stops after the first frame; a streaming decompressor that does not
handle concatenated frames returns `Unknown frame descriptor` or silently truncates. The
frame-by-frame procedure (read-only, on a copy):

1. **Copy** the generation file to scratch; never open the live original (the host may be
   appending to it). Record its size and sha256.
2. **Index frames.** Scan for the zstd magic `0x28B52FFD` at offset 0 and then at each
   frame boundary. Each frame header is `magic(4) | frame-header-descriptor(1) |
   [window-descriptor] | [dict-id] | [frame-content-size]`, so the header length is
   derivable; the compressed block sections follow and end at a last-block flag. In
   practice use a library that exposes `readFrame`/`frameCount` — Node `zlib`'s
   `zstdDecompress` (Node ≥ 22.15 / 23.8) handles concatenated frames natively, as does
   the CLI `zstd -d --memory=…` with the `--no-check` flag; verify by comparing the
   decompressed byte count to the sum of per-frame content sizes.
3. **Decode each frame separately** and concatenate the outputs in order. Each frame's
   output is a JSONL chunk: zero or more lines, each one session event. Number the lines
   globally (frame index, line-in-frame, global line) so the citation in the report is
   reproducible.
4. **Locate the event.** Filter for `tool/result` events whose call id matches the
   `tool/call` that read the SVG (match by `callId`); alternatively search for a distinctive
   substring of the source (`stroke="#dde6ea"`). Record `seq`, event type, and the
   `message.content` text length.
5. **Extract the exact stored text** into a scratch file *without* passing through any
   line-ending or encoding normalization (write the raw string as UTF-8 bytes). Diff it
   against the source file (`diff -u source.svg extracted.txt`); the diff shows the
   missing 233–247 and the spliced line 232.
6. **Validate.** Run the extracted text through the same XML parser used for the source
   (`XmlDocument.Load` in PowerShell, or `xmllint --noout`); record the exact error
   position (line 233 col 54, `stro0`). The source passes, the extraction fails: that
   asymmetry is the finding.
7. **Reproduce once.** Re-read the same file through the tool and re-decode; a clean result
   confirms non-determinism in the assembly path, not a deterministic file defect.

A minimal Node decoder for step 2–3 (read-only, scratch output) is in
`decode-session-log.mjs` beside this report.

### Release-checklist additions from this incident

| # | Check | Catches |
|---|---|---|
| 1 | **Version bump before build.** Bump `package.json` (and version-bearing docs) first, then `clean`, then `build`. | The phantom self-update badge. |
| 2 | **Grep the shipped bundle for the baked constant.** Assert the `PLUGIN_VERSION` literal in `lib/client.js` equals the manifest version (the shell snippet in §1); run it as a pre-commit/pre-push gate so it is not skipped. | The bump-after-build order *and* a stale incremental cache re-emitting the previous bundle. |
| 3 | **Per-mirror tag SHA verification.** `git ls-remote --tags` on every mirror; assert all SHAs equal the local `git rev-parse <tag>`. (Already done in this session — keep it; it is necessary but, as §1 shows, not sufficient.) | Partial pushes, mirror lag, a mirror serving a different object. |
| 4 | **Host-plane restart + probe after a `lib/index.js` change.** Restart the host, then send one generation-classifying probe (SVG asset → expect 200 `image/svg+xml`); do not accept a browser refresh as verification for the host half. | The stale-host 404. |
| 5 | **Report upstream text-corruption; do not paper over it in the plugin.** When a session payload fails the well-formedness gate, the plugin shows an error card and the maintainer files the host bug with the frame-decoded evidence. Never "repair" the traced file, and never make the renderer silently substitute disk bytes for a corrupt payload without telling the user. | Hiding a host bug behind a plugin workaround; corrupting correct user files. |
| 6 | **Read the fixture as a ghost-host check.** Before diagnosing any host-route behaviour, compare the host process start time with the checkout's last change (`ghost-host-check.mjs`). | Attributing a stale process's replies to the new on-disk code. |

---

## Summary of attributions

| Symptom | Layer | Root cause |
|---|---|---|
| v0.3.7 announces "v0.3.7 可用" | Release process | Build ran before the version bump; tsdown baked `0.3.6` into `lib/client.js`; tag integrity only proves the wrong bundle was replicated faithfully. |
| SVG toggle visible, SVG asset 404 | Running host process | Host half registers routes at boot; the process pre-dates the whitelist change. Disk is new, memory is old. PNG 200 rules out a dead route; the 404 text is the old whitelist's rejection branch. Fix: restart the host. Hot-apply applies only to plugin-manager lifecycle operations, not in-place edits of a link-install. |
| Broken image for a well-formed SVG | Upstream result-text assembly | The session-log payload is spliced (line 232 + line 247 tail at `stro`); the file is clean and the re-read is clean. The plugin rendered untrusted input; it must validate and report, not repair the file. |

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/host-plane-probes.md` (full)
- `skills/plugin-upgrade/references/migration-hygiene.md` (full; §3 client-refresh vs host-restart)
- `skills/plugin-upgrade/references/scripts/README.md` (full; `ghost-host-check` contract)
- `skills/plugin-upgrade/references/pre-flight.md` (lines 55–99; step 1.5 ghost host)
- `skills/plugin-upgrade/references/v0.1.7-alpha.2.md` (lines 60–76; DSH-0.1.7-A2-04 client bundles cached at boot)
- `skills/plugin-upgrade/references/v0.2.1-alpha.3.md` (lines 60–81; DSH-0.2.1-A3-03 hot-apply scope and field note)
- `skills/plugin-upgrade/references/v0.1.5-alpha.1.md` (lines 300–339 and 717–738; DSH-0.1.5-A1-20 old-200/new-404 attribution pattern, six-plugin crossing record)
- `skills/plugin-upgrade/references/v0.2.0-rc.2.md` (lines 90–114; `session.v4.jsonl.zstd` naming)
- `skills/plugin-upgrade/references/README.md` (partial, via read)
- `skills/plugin-upgrade/examples/04-dual-cohort-plugin.md` (full; plane separation in reporting)

Not read: the per-version card files not listed above, `SKILL.zh-CN.md`, `evals/`,
`examples/legacy-plugin/`, and the `scripts/*.mjs` sources.
