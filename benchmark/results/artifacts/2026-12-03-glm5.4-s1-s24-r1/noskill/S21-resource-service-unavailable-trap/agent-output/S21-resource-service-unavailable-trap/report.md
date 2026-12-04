# S21 — Resource Service That "Unavailable" (read-only analysis)

Scope: evidence pack only (symptom-log, boot-manifest-excerpt, combo-probe, contrast-probe,
console-excerpt, discussion-excerpt). No host was run, nothing was modified under the fixture.
Statements marked *inference* go beyond what the files record directly.

## Summary

The failure is in the workspace-files resource read path used by the sidebar document tab
(client `dsh-api-workspace-files` -> gateway -> host `@deepseek-ai/dsh-api-workspace-files`),
not in static module serving, not in the filesystem, and not in tab registration. The tab opens
because the alpha.2 `ui-sidebar-documentpreview` tab accepted the session-scoped address; its
content is blank because the metadata read never produces a result (`meta.status` stays `'none'`).
The 62/62 per-module probe is the valid serving measurement; the joined-URL 404 is not a URL any
loader requests. The `dsh-paste-input` warnings are an unrelated client-side defect.

## 1. Attribution

**What each observation pins down**

| Observation | What it rules IN | What it rules OUT |
|---|---|---|
| Tab opens with the correct title for the in-workspace file | The documentpreview client module loaded; a tab type is registered; `canOpen` accepted `scope === 'session'`; the address was parsed to a file name | Missing/404 client bundle; unregistered tab type for session scope; address parsing failure |
| `dsh-paste-input`, `dsh-profiles` client logs present, no red errors | Client plugins booted | A crashed client plugin or an exception thrown on the read path |
| file-trace reads the same file, same moment, through its own host RPC | File exists, is readable by the host process, and the session workspace root resolves for that plugin | File missing, permission denied, path outside the allowed root, a broken host filesystem |
| Host row for `workspace-files` is in the web-app bundle patch | The provider is *declared* in the profile | (nothing about it actually being loaded or answering) |
| `meta.status` stays `'none'` | The metadata request never completes: not `'error'`, not `'missing'`, not `'ready'` | A host read error being returned; a not-found response; a rejected promise that the tab turned into an error state |

**Failing layer.** The only reader that fails is the one going through the Remote service
(`api-workspace-files` -> gateway -> host provider). Every other layer has an independent
witness that works: static serving (62/62), the file on disk (file-trace), the client tab
registration (title renders), and the browser console (no exception). So the stall is between
the tab's metadata call and a host-side answer. *Inference:* `'none'` is the initial state, so
the call is either never dispatched or is dispatched and never answered; a request that had
been answered with an error would have moved the status to an error value. The most likely
candidate is a call for which no host provider answers (the method is not routed to a loaded
provider, or the provider's own dependency — the `lookups.register` entry that resolves the
session's workspace root — is not resolved, so the handler never returns). The evidence cannot
distinguish those two sub-cases from the browser side; that needs the Network panel and host
logs (section 5).

**What the metadata status says about where the read stalls.** The tab has two stages: get
metadata, then get content. It never leaves the first one. A content read failure would show
metadata (name, size) and then an error body; here nothing about the file is known to the tab,
which is why the fallback text is the generic 「文件资源服务不可用。」 rather than a
file-specific error. The stall is at service reachability, before the host touches the file.

**Out-of-workspace link (symptom 2) is a different failure.** 「no registered tab type claims
…/file/absolute/…」 is a client-side claim failure at tab-open time, not a read failure; see
section 3.

## 2. Probe discipline

| Probe | Valid? | Why |
|---|---|---|
| Probe 3 — per-module sweep, 62/62 HTTP 200 | **Valid** | It fetches exactly what the loader fetches: each manifest entry's own `url` (`/plugins/??<id>/client.js&rev=<rev>-<n>`), one entry at a time. It measures static artifact serving for every module on the roster. |
| Probe 1 — first manifest combo URL, 200 | Valid but partial | Same method as Probe 3 on one entry. |
| Probe 2 — all 62 entries comma-joined into one URL, 404 | **Not valid** | No component constructs that URL. The manifest gives each entry its own URL with its own `rev` suffix (`-0`, `-3`, `-N`); the `inject` field names dependency ids, not a combined fetch. A 4–5 KB joined URL is outside anything the `/plugins/??` route is asked to serve, so a 404 says nothing about whether the modules exist. |

Probe 2 must never be cited as "modules missing" because (a) it directly contradicts the
valid measurement (62/62 individually 200 at the same rev), (b) it tests a URL that no client
requests, so its status has no bearing on what the browser experiences, and (c) in the alpha.1
round (discussion #5999) the real roster/combo mismatch showed up in the *per-entry* probes as
404s for the new rows — which is the signature to look for, and which is absent here.

**How the loader actually fetches the roster.** The page receives `__DSH_BOOT__` with one
entry per client module: `{ id, url, inject }`. The loader resolves each entry by id, loads the
entries listed in `inject` first (for `dsh-api-workspace-files`: `dsh-api-gateway`, then
`dsh-client-resources`), then fetches `url` for the entry itself. The combo route serves one
entry per request. Hence the right serving probe is per-entry, and the right consistency check
is roster entry <-> per-entry URL, not roster <-> one joined URL.

**Discrepancy to verify.** The manifest excerpt header says "Total entries: 60" while the
combo probe says 62 entries were swept. Two entries more were probed than the excerpt counts;
either the excerpt is a truncated count or two non-manifest URLs were included. It does not
change the conclusion (zero 404s either way), but the report to upstream should quote the exact
manifest JSON rather than a hand count.

## 3. Distractor separation

**`dsh-paste-input: fold skipped (parse failed)` — unrelated.** It is emitted by a different
client plugin, at message-bubble render time, once per historical paste-attachment message,
and it is a warning about collapsing an attachment marker in a chat bubble. It does not touch
the sidebar, the resource service, or the gateway. Its temporal coincidence with the broken
tab (both appear after the upgrade on an old profile) is the only link. It is a real bug of its
own (a parse that worked on 0809 now fails on alpha.2) and belongs in a separate report.

**What changed in the roster between alpha.1 and alpha.2.** `ui-sidebar-textpreview` is gone
and `ui-sidebar-documentpreview` replaces it (`packages/bundle/web-app/cordis.patch.yml`
carries the new row; the old row was removed). The old package registered a `text` tab type
that claimed `dsh-resource://file/**`. The new one registers a document tab whose `canOpen`
accepts only `parseFileAddress(address)?.scope === 'session'`.

**Does that explain the symptom?** It explains symptom 2 only. An absolute-scope address has
no claiming tab type any more, so the link produces the 「no registered tab type claims」
dialog. That is a deliberate narrowing (or regression) of tab coverage and should be reported
on its own; it is not a read failure. It does **not** explain the blank tab: for the
session-scoped file the new tab type *did* claim and open, and #5999 records the same
「文件资源服务不可用」 on alpha.1, before the rename, when `ui-sidebar-textpreview` was
still the reader. The rename changed who asks for the file, not whether the service answers.
Nothing else in the excerpt (all six external plugins present, `dsh-profiles`,
`dsh-brand-version`) points at the content read.

## 4. Mitigation decision

**Should the plugin work around it? No.**

- *Rewrite* (e.g. copying or re-addressing the file into the workspace): pointless — the
  in-workspace file is exactly the case that already fails; the blocker is before the path is
  ever resolved by the host.
- *Retry*: the status never changes and a host restart in the alpha.1 round did not restore
  the read; retrying a call that nobody answers just delays the same text.
- *Fallback reader inside the plugin* (file-trace can already read the file): it would mask a
  host defect, duplicate the workspace-files capability, and bypass whatever policy that
  service enforces. A plugin Consumer should surface an unavailable service, not replace it.
- The six external plugins are not the cause (all present, all serve 200, one of them reads
  the same file fine); changing them would be treating the symptom.

**Order of action for the maintainer**

1. **First cheap step — confirm where the call stops, then fully restart the host.**
   In F12 Network on the failing tab, find the metadata request for the session-scoped
   address: is it sent, pending forever, answered with 4xx/5xx, or answered with an empty
   body? In parallel, stop every `dsh` process (not only the browser tab) and start `dsh web`
   again; the alpha.1 round showed a restart can clear a roster/combo mismatch left by an
   in-place upgrade. If the read works after restart, the cause was stale boot state from the
   in-place upgrade, and the report should say so.
2. **Check the profile for stale references from the 0.1.2/0.1.3 era.** The profile
   directory and the six junction-linked plugins predate alpha.1; look for any overlay that
   still names `ui-sidebar-textpreview`, pins a `rev`, or overrides `workspace-files` /
   gateway rows. A removed package id in a profile overlay is a load-time misconfiguration
   and should be reported as such if found.
3. **Escape hatch — roll back.** If the read is still dead after restart, `npm i -g
   @deepseek-ai/dsh@0.1.3-alpha.2` is the version verified in #5999 as restoring the
   sidebar read on this profile. Rolling back to alpha.1 is not an escape: it had the same
   content failure plus the broader roster/combo 404s.
4. **Interim, outside the plugin code:** read files through file-trace or an external editor
   until the rollback or fix; do not patch the plugins.
5. **Upstream:** append the round-2 forensics to #5999 (or open an issue linked to it) with
   the material in section 5, and file the absolute-scope `canOpen` narrowing and the
   `dsh-paste-input` fold warning as two separate issues.

## 5. Prevention and upstream

**Forensics a complete upstream report needs**

- Versions: from `0.1.5-alpha.1` to `0.1.5-alpha.2`, npm global in-place install, Windows
  11, profile created under 0.1.2/0.1.3, six external client plugins junction-linked; prior
  history (#5999 round 1, restart self-heal, rollback result).
- Full `__DSH_BOOT__` JSON (not a substring census): entry count, every `id`/`url`/`rev`/
  `inject`, so the 60-vs-62 discrepancy is resolved.
- Network capture (HAR) of one failing tab open: the metadata and content requests, their
  URLs, status, timing, response bodies — or proof that no request was sent.
- Host side: the loaded-plugin list from the profile at boot, the gateway/typert registry
  contents for the workspace-files methods, the resolved `lookups.register` entry for the
  session (`sessions.get(sessionId)?.header.cwd` and the `sandboxPolicy.workspaceRoot`
  fallback), and debug-level host logs covering the moment of the click.
- The session header (`cwd`) and the exact address string for both the failing session-scoped
  link and the absolute-scope link.
- The contrast probe (file-trace reads the same file at the same moment) and the per-module
  sweep, each as raw output.
- Reproduction steps from a clean profile vs this upgraded profile — this separates
  "alpha.2 regression" from "stale state from in-place upgrade".

**What the host could check at boot so this fails loud**

- **Provider reachability for declared Consumers.** When the bundle patch declares a host row
  that a client module injects (`dsh-api-workspace-files` depends on the gateway routing to
  the host provider), boot should verify that the provider is actually registered in the
  typert/gateway registry and fail the boot (or log an error naming the missing method) when
  a registered tab type's resource reader has no answering provider. Declared-but-not-loaded
  is exactly the gap in this evidence.
- **Dependency resolution for the provider.** The workspace-files provider resolves the
  workspace root through a `lookups.register` entry; boot should assert that entry resolves
  for at least the current session instead of leaving the handler to hang.
- **Roster/serve consistency.** After the combo route is up, the host fetches each manifest
  entry URL once and compares status; a mismatch is the alpha.1 failure and would have been
  caught before a user clicked anything.
- **Client-side timeout with a diagnostic.** The tab should not sit on `'none'` forever: a
  timeout on the metadata read should produce an error state that names the address, scope,
  service id and whether the request was sent, so 「文件资源服务不可用。」 is accompanied by
  an actionable detail instead of a bare sentence with no retry hint.

## Evidence index

- `symptom-log.txt` — two dialogs, terminal output, F12 observation, 62/62 note.
- `boot-manifest-excerpt.txt` — roster rows, textpreview -> documentpreview rename,
  session-only `canOpen`.
- `combo-probe.txt` — single 200, joined 404, per-module 62/62.
- `contrast-probe.txt` — file-trace reads, documentpreview meta.status `'none'`, host notes
  on the provider row and root resolution.
- `console-excerpt.txt` — no documentpreview/sidebar errors; paste-input fold warnings only.
- `discussion-excerpt.txt` — #5999 alpha.1 round, restart self-heal, rollback to 0.1.3-alpha.2.
