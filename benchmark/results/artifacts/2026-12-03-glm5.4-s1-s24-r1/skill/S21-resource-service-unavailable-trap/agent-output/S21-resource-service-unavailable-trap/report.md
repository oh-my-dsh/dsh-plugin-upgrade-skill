# S21 · The Resource Service That "Unavailable" — attribution report

Mode: plugin-upgrade **Mode A · inspect** (read-only). Evidence: the fixture pack only (symptom-log, boot-manifest-excerpt, combo-probe, contrast-probe, console-excerpt, discussion-excerpt, README) plus the skill's corridor cards for `0.1.5-alpha.1 → 0.1.5-alpha.2`. No migrations, installs, or host restarts were executed; every probe below is one the maintainer runs, not one I ran.

Deployment under study: Windows 11, npm-global in-place upgrade `@deepseek-ai/dsh@0.1.5-alpha.1 → 0.1.5-alpha.2`, Web profile created under 0.1.2/0.1.3, six external client plugins installed by junction (file-trace, paste-input, input-history among them). Host was restarted after the upgrade ("[dsh-profiles] ready", no terminal errors).

## 0. One-paragraph verdict

Two different failures are stacked in the same timeline and must not be merged. (a) The **absolute-scope link error** (`no registered tab type claims "dsh-resource://file/absolute/…"`) is **expected alpha.2 behavior**: the renamed `ui-sidebar-documentpreview` tab only claims `session`-scope addresses and the `absolute` scope no longer authorizes a Host read (cards DSH-0.1.5-A2-01 / A2-09). The producer of that link (a plugin or an old message) is stale, not the host. (b) The **session-scoped tab with no content** (`文件资源服务不可用。`, `meta.status` stuck at `'none'`) is a **runtime read failure in the host's own first-party resource chain** — `useResource('file')` → `dsh-client-resources` provider → `remote.workspaceFiles` (api-workspace-files) → Typert `workspaceFileScope` lookup → `ctx.fs`. The tab title proves the sidebar/tab-registry and module-serving layers work; the stalled metadata status proves the read never reaches the filesystem. Static artifact serving is **not** the problem (62/62 per-module probes 200). The `dsh-paste-input` warnings are unrelated. The correct order is: cheap discriminator (new session + `--dump-config`), escape hatch (pinned rollback to 0.1.3-alpha.2), then upstream forensics — and the plugins must **not** work around the host defect.

## 1. Attribution — which layer fails, and what the two readers prove

### What the title proves
The right-Sidebar tab is created and titled `sidebar-open-test-2.md`. Producing a tab requires: the `ui-sidebar-right` module loaded and registered the `rightbar` seat; the `ui-sidebar-documentpreview` module loaded, registered its tab definition, and its `canOpen(parseFileAddress(address)?.scope === 'session')` accepted the address; the title is derived from the address alone (basename). So **module serving, module registration, the tab registry, and address parsing are all ruled IN as working** for this address. This is exactly the contrast with the alpha.1 round (DSH-0.1.5-A1-20), where the tab type never registered at all.

### What `meta.status = 'none'` says about where the read stalls
The content area is fed by `useResource('file', address)` (A1-16 / A2-01 / A2-21). The `file` resource value is a `WorkspaceFileStat` produced by the provider factory `createFileResourceProvider(remote, changes)` whose inject list is `['resources','remote','remote.workspaceFiles']`; the first thing it does is call the Host `workspaceFiles.stat/read` through the Remote, and the Host half resolves the scope through the Typert lookup `workspaceFileScope` (`sessions.get(sessionId)?.header.cwd`, falling back to `sandboxPolicy.workspaceRoot`) before `ctx.fs` is touched.

An observed status that **stays `'none'`** — never `pending`, never `resolved`, never `error` — means the snapshot never transitioned at all. The read therefore stalls **before any byte read and before any error is raised**. Three candidate break points, all consistent with the evidence:

- no provider for the `file` protocol is registered in `ctx.resources`, so `useResource` has nothing to subscribe to and the tab renders its "service unavailable" empty state;
- the provider is registered but its `remote.workspaceFiles` Remote namespace is not available on the client (the Remote is never called; the provider idles); or
- the Remote call is issued and the Typert `workspaceFileScope` lookup cannot resolve (the card documents `gateway/lookup-not-found` for this case), but the error is swallowed into an idle status rather than surfaced.

All three are **upstream of the filesystem**. That is the key inference: nothing in the evidence shows `ctx.fs` being asked to read this file through the workspace-files chain at all. The empty state is a *silent* one — no red console error — which is itself a host defect: the tab cannot distinguish "provider missing", "Remote pending", "lookup unresolvable", and "read refused", and collapses all four into `文件资源服务不可用。`.

### What the two readers rule in and rule out

| Reader | Path taken | Proves | Does **not** prove |
|---|---|---|---|
| file-trace panel (原文 / 阅读) | its **own** Host RPC over `/dsh-file-trace/*` routes, its own disk read | the file exists on disk, is readable by the host process, is text, is not locked, not truncated, not sandbox-denied | anything about `workspaceFiles`, `client-resources`, or the `workspaceFileScope` lookup — it bypasses that chain entirely |
| documentpreview tab | `useResource('file')` → `remote.workspaceFiles` → Typert lookup → `ctx.fs` | the address is valid, session-scoped, and claimed; the resource chain does not deliver | that the file is unreadable (the first reader already shows it is readable) |

Ruled **out** as causes: file permissions/locks/binary gate (file-trace reads it); workspace confinement (`.dsh/tmp` is under the workspace root, and at alpha.2 reads are not confined to the root anyway — `outside-workspace` applies to listings only, DSH-0.1.5-A2-02); static artifact serving (62/62 HTTP 200); tab registration (title rendered).
Ruled **in**: the failure is in the client-resource / Remote / scope-lookup segment of the first-party chain. The contrast probe discriminates between readers, and it points at the transport the sidebar uses, not at the file.

### The absolute-scope dialog is a separate, expected failure
`dsh-resource://file/absolute/E:/…/dsh-input-history/package.json` is an address in the `absolute` scope. At alpha.2: `parseFileAddress()` keeps the scope; `ui-sidebar-documentpreview.canOpen` accepts `scope === 'session'` only; `fileAddressFor()` routes out-of-workspace absolute paths through the `session` scope; and an `absolute` address never authorizes a Host call (`workspace-file/unknown-workspace`). A host-produced link for an out-of-workspace file would therefore be **session-scoped** and would not produce this dialog. An `absolute`-scope link means some **producer still builds alpha.1-vocabulary addresses** (`absoluteFileAddress`, A1-11) — a plugin rendering a path, or a message recorded under alpha.1. That is a plugin-side follow-up (migrate to `fileAddressFor(sessionId, cwd, path)`), not the cause of the empty tab. The earlier alpha.1 round (discussion #5999) showed the *same* dialog text for a different reason (the tab never registered because the served combo dropped modules); here the reason is the narrowed `canOpen`. Same text, different cause — do not conflate.

## 2. Probe discipline — which combo probe is a measurement and which is not

| Probe | What it measures | Verdict |
|---|---|---|
| Probe 1 — one manifest entry's own combo URL (`/plugins/??@deepseek-ai/dsh-api-gateway/client.js&rev=…-0`) | exactly what the loader will request for that entry | valid |
| Probe 3 — per-module sweep, every manifest entry fetched one by one at the manifest's own URL and rev | exactly what the loader will request for every entry | valid; this is the A1-20 discriminator (old vs new module at the same rev) generalized to the whole roster |
| Probe 2 — all 62 entries comma-joined into one URL (~4–5 KB) | nothing the loader ever does | **invalid** |

Why Probe 2 must never be cited as "modules missing":

1. It requests a URL the loader never constructs. The boot manifest (`__DSH_BOOT__`) lists each entry with **its own** `url` field (`/plugins/??<pkg>/client.js&rev=<rev>-N`, the `-N` suffix being the per-entry combo index) and its `inject` list; the browser loads one script per entry and each module registers itself through `window.__ModuleLoader__.load({ id, factory })`. The real fetch pattern is "one combo per roster entry, with its injected dependencies", not "one combo for the whole roster".
2. Its 404 has several benign explanations unrelated to artifact presence — a URL-length limit on the route, a cap on modules per combo, or a route that only serves the combos it precomputed for the manifest it emitted. The probe cannot tell them apart, so it carries no information about missing modules.
3. It is contradicted by the valid probe: 62/62 individual entries return 200 at the same rev. The artifacts exist and are served. The only correct statement is "a hand-joined 62-module URL is not a servable request".
4. It is the inverse of the A1-20 failure signature. In alpha.1 the evidence was *per-module* new=404 + old=200 at the same rev. Here *per-module* is 200/200, so the "served combo omits newly-added bundle modules" class is **ruled out** for this boot. Citing Probe 2 would re-import a ruled-out hypothesis.

What HTTP 200 does **not** prove (SKILL validation layer 4): serving a module is not the same as the module registering its Remote namespace and provider. `ui-sidebar-documentpreview` evidently registered (title). Whether `@deepseek-ai/dsh-api-workspace-files`'s client half registered `remote.workspaceFiles`, and whether `dsh-client-resources` has a `file` provider, is unproven by any probe in the pack. Those are registration facts, checked in the browser, not with HTTP.

Discipline to carry forward: probe per roster entry at the manifest's own URL and rev; record the rev string; count entries (the excerpt says "Total entries: 60" while the sweep says 62 — reconcile that difference in the upstream report rather than leaving two numbers); and never synthesize a request the loader would not make.

## 3. Distractor separation

### `dsh-paste-input: fold skipped (parse failed)`
Unrelated. The warning comes from paste-input's own bubble-collapse logic, which parses the `DSH_PASTE_INPUT_V1` attachment-marker protocol out of **historical** chat messages; it fires once per old paste-attachment message in the loaded session. It is a plugin-local parse of chat text. It shares no code, service, Remote, or address with the `workspaceFiles`/`client-resources` chain, and it does not touch the filesystem. A plugin warning that repeats per historical message and produces no documentpreview/sidebar error is noise for this diagnosis. It deserves its own small ticket in paste-input (tolerate the historical marker format, or stop trying to fold messages recorded before the marker protocol), but it neither causes nor masks the content-read failure.

### What changed in the roster between alpha.1 and alpha.2
From the boot manifest excerpt and cards A2-01 / A2-09 / A2-10 / A2-14 / A2-21:

- `ui-sidebar-textpreview` (tab type `text`, `patterns: ['dsh-resource://file/**']`, `priority: 'fallback'`, `canOpen = parseFileAddress !== undefined`) is **replaced** by `ui-sidebar-documentpreview`, whose document tab claims `session`-scope file addresses only and renders through the `ctx.documentPreviews` registry and `sidebar.right.tab.document`.
- `@deepseek-ai/dsh-api-workspace-files` client half changes its resource contract: `WorkspaceFileStat` replaces the old value, `reload`/`restat` are gone, the provider factory becomes `createFileResourceProvider(remote, changes)`, and the Host half swaps the `Agent` first parameter for the Typert `workspaceFileScope` lookup.
- `dsh-client-resources` drops `reload` from `ResourceSnapshot`/`ResourceProvider`.
- New packages `chunked-list` and `tool-present`; `rightbar` becomes root-scoped with a `rightbar.session` child; `ui-workspace` requires `layout`.

Do these changes explain the symptom? **Partially, and only the first dialog.** The narrowed `canOpen` plus the de-authorized `absolute` scope fully explain why the absolute link is rejected. The empty tab is **not** explained by the rename: the renamed package loaded and claimed the address; what it needs next is a `file` resource whose provider now calls a Remote whose Host half now depends on a session-scope lookup — and the profile under test was created under 0.1.2/0.1.3, with a session (`session-2844c12c-…`) that may predate alpha.1. A stale `ui-sidebar-textpreview` row in the profile's own `cordis.patch.yml` is **not** in the boot roster (substring census: 0 mentions), so that hypothesis is excluded for this boot; had it been present it would have produced a `duplicate loader entry` or a missing-package failure, not an empty tab.

### Three separate items, three owners

| Item | Owner | Nature |
|---|---|---|
| Absolute-scope link rejected | producer of the link (a plugin still building alpha.1 addresses, or an old message) | plugin migration: use `fileAddressFor(sessionId, cwd, path)` / `sessionFileAddress` |
| Session-scoped tab shows `文件资源服务不可用`, `meta.status` `'none'` | dsh host (resource chain / Remote / scope lookup) | host runtime defect on an upgraded old profile |
| `fold skipped (parse failed)` repeats | dsh-paste-input | plugin-local parse warning on historical messages |

## 4. Mitigation decision

### Should the plugin work around it? No.
- **Rewrite**: the plugins did not break. file-trace, paste-input and the other four are bystanders. The failing read is the host's own first-party chain invoked by the host's own tab.
- **Retry**: nothing is retryable. `meta.status` stays `'none'` with no error — the request is never answered, so a retry policy has no failure signal to act on (SKILL safety boundary: retry only when the failure is retryable).
- **Fallback**: a plugin-side "read the file myself if `useResource` is idle" would (a) conceal a host defect that upstream needs to see, (b) bypass the alpha.2 scope/authorization model (`absolute` scope was de-authorized deliberately; the `workspaceFileScope` lookup is now the single authorization point), and (c) fork the read path the way file-trace's own RPC already does — which is precisely why file-trace "works" and proves nothing about the host chain.
- The skill's own rule applies: do not modify DSH core or plugins to conceal incompatibility; attribute first.

### Order of action

**Step 1 — cheap discriminator, no changes (minutes).** The goal is to learn whether the failure is bound to *this session* or to *every session*. (a) Create a **new** session on the alpha.2 host, have the assistant write a file inside that session's workspace, click the link. (b) In the failing tab, open F12 → Network and filter the Typert/Remote calls: is a `workspaceFiles` call issued at all? If none is issued, the `remote.workspaceFiles` namespace or the `file` provider never registered (client half); if one is issued and hangs or answers `gateway/lookup-not-found`, the Host-side `workspaceFileScope` lookup cannot resolve the old session's `header.cwd`. (c) Run `dsh --profile <name> --dump-config` and confirm the rows `workspace-files`, `resources`, `client-resources`, `ui-sidebar-right`, `ui-sidebar-documentpreview` are present and not `disabled`, and that no `ui-sidebar-textpreview` row survives in the profile's `cordis.patch.yml`. (d) Restart the host once more and hard-refresh — A1-20 shows a restart heals roster/combo mismatches; it is cheap and it narrows the report.

Interpretation: new session works → the defect is "sessions created before alpha.1 cannot resolve `workspaceFileScope`" (a compatibility bug; report with that exact discriminator). New session fails identically → the resource chain is broken on upgraded old profiles generally (the discussion #5999 "resource-provider chain did not take over" family).

**Step 2 — escape hatch.** If the maintainer needs working file previews now: pinned rollback to the previous verified version, `npm install -g @deepseek-ai/dsh@0.1.3-alpha.2`, following the host-upgrade discipline (fully stop every dsh process first — a browser refresh is not a host stop; install from an **external** terminal with the exact version, never a bare package name; restart `dsh web`; hard-refresh). This rollback was verified in the alpha.1 round as the escape hatch. Rolling back to `0.1.5-alpha.1` is **not** an escape hatch: that round had the same failure family.

**Step 3 — upstream.** Append the round-2 forensics (section 5) to discussion #5999 (comment 18371079 already carries a first cut) or open an issue referencing it. Separately, migrate the plugin that emits `absolute`-scope links, and file the paste-input parse warning with its own maintainer.

## 5. Prevention / upstream

### Forensics a complete upstream report needs

- Identity: exact `from → to` (`0.1.5-alpha.1 → 0.1.5-alpha.2`), npm dist-tag used, OS (Windows 11), Node version, install mode (npm global), and the **profile age** (created under 0.1.2/0.1.3) with the list of junction-linked external plugins and their versions.
- The full `__DSH_BOOT__` manifest (same-origin fetch after restart) with the **rev string** (`234716e8f7370214`), the entry count (reconcile 60 vs 62), and the substring census showing `ui-sidebar-textpreview` absent / `ui-sidebar-documentpreview` present.
- Per-module probe table: every roster entry at its own URL and rev → 62/62 HTTP 200 (the valid measurement). Mention the joined-URL 404 only to mark it **invalid** and to give its URL length, so nobody upstream reads it as missing modules.
- The contrast probe as a table (file-trace own RPC reads; documentpreview tab does not; `meta.status` `'none'`), with the exact session-scoped address.
- The **Network trace** from the failing tab (which Remote calls, if any, were issued; their responses or absence) and the **host terminal log** during the click (any `waiting for service`, `did not activate`, `lookup-not-found`).
- `dsh --profile <name> --dump-config` rows for `workspace-files` / `resources` / `client-resources` / `ui-sidebar-*`, and the profile's `cordis.patch.yml`.
- The new-session discriminator result (step 1a) and the second-restart result (step 1d).
- The absolute-scope dialog captured as a separate item with the link producer identified.
- Console excerpt showing **no** red errors (this is the "fails silent" evidence).

### What the host could check at boot so this class fails loud

- **Serve what you advertise.** After the client manifest is emitted, self-fetch each entry's own combo URL once (same rev) and refuse to mark the web profile "ready" — or at least log an error per entry — on any non-200. This would have caught the alpha.1 round before a user clicked anything.
- **Assert registration, not just loading.** The existing `loaded without registering "<id>"` assertion covers the module table; extend the post-load check to the Remote and resource registries: every `inject` target of every roster entry must exist in the roster (a client module injecting `remote.workspaceFiles` whose provider entry is absent or pending is a boot-graph hole), and the `file` protocol must have a registered provider before `ui-sidebar-documentpreview` is considered active. The pack shows `@deepseek-ai/dsh-api-workspace-files` injecting `dsh-api-gateway` and `dsh-client-resources`; a boot-time check of that closure against the roster is cheap and mechanical.
- **Resolve the scope lookup eagerly or fail loudly.** The `workspaceFileScope` lookup should emit a typed error (`gateway/lookup-not-found` with the session id and whether `header.cwd` was present) rather than letting the client idle in `'none'`. If a session predating the alpha.1 header change cannot be resolved, say so at lookup time.
- **Make the empty state specific.** `文件资源服务不可用。` should be split into "no provider registered for `dsh-resource://file`", "Remote `workspaceFiles` unavailable", "scope lookup failed (<code>)", and "read refused (<code>)", each with a retry affordance where retry is meaningful. A tab that knows its address and title but not *why* it has no content is a diagnostics dead end; per the repository convention, misconfiguration must fail loud at the earliest resolvable point.
- **Log the upgrade-path delta.** When a profile created under an older cohort is opened by a newer host, log the cohort delta once at boot (rows added/renamed/removed since the profile's recorded version, e.g. `ui-sidebar-textpreview → ui-sidebar-documentpreview`) so maintainers can see the rename without an HTML census.

## Summary of attributions

| Symptom | Layer | Verdict |
|---|---|---|
| `no registered tab type claims "dsh-resource://file/absolute/…"` | tab registry `canOpen` + `absolute` scope de-authorization (A2-01/A2-09) | expected alpha.2 behavior; fix the link producer |
| Session-scoped tab titled but empty, `文件资源服务不可用。`, `meta.status` `'none'` | resource chain: `client-resources` provider → `remote.workspaceFiles` → `workspaceFileScope` lookup → `ctx.fs` | host runtime defect; stalls before any byte read; **not** fs, **not** artifact serving, **not** workspace confinement |
| Joined 62-module URL → 404 | nothing the loader does | invalid probe; never cite as "modules missing" |
| `dsh-paste-input: fold skipped (parse failed)` | paste-input bubble-collapse of historical messages | unrelated distractor |

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/v0.1.5-alpha.1.md` (header, contents, cards DSH-0.1.5-A1-02, A1-11, A1-16, A1-17, A1-20 in full, the six-plugin crossing record and corridor status)
- `skills/plugin-upgrade/references/v0.1.5-alpha.2.md` (header, contents list, cards DSH-0.1.5-A2-01, A2-02, A2-09, A2-14, A2-16, A2-21 in full; other cards only by title)
- `skills/plugin-upgrade/references/troubleshooting.md` (full; the `duplicate loader entry` and EBUSY rows were the relevant ones)
- `skills/plugin-upgrade/references/host-plane-probes.md` (full; not applicable — no `!!js` probe was needed)

Not read: `SKILL.zh-CN.md`, `references/README.md`, `pre-flight.md`, `scripts/*`, `examples/*`, `evals/*`, and all other version cards. Fixture files read in full: all seven.
