# S14 · Link-Install File-Lock Trap — Diagnosis and Recovery Report

Plugin: `@org/dsh-attach-input` v0.2.11 (lib-only Web plugin, no build step; shipped files are `lib/client.js` + `lib/index.js`).
Mode: read-only diagnosis (plugin-upgrade skill, Mode A). Nothing under the fixture, the profile, or the repo was touched; no commands in this report were executed.
Evidence: `fixture/profile-introspection.txt`, `fixture/copy-session.txt`, `fixture/maintainer-thread.md`.

---

## TL;DR

- The profile entry is a **Junction** whose target is the repo itself. The repo tree *is* the installed copy. Your step-1 edits were already deployed the moment you saved them.
- Every `Copy-Item` was copying a file onto itself. It was never necessary, and it could never succeed while `dsh web` was running, because the running **host** process holds `lib/client.js` / `lib/index.js` open. Closing the browser tab releases nothing — the browser is not the process holding the handles.
- The rename-aside went *through* the junction and renamed the only physical files. There were never two copies to lose; there was one, and it is now sitting beside you under the `.old2` names.
- Recovery: rename `.old2` back, `node --check`, fully stop the host, restart `dsh web`, hard-refresh the browser, verify the new code by a marker you control.

---

## 1. What the profile entry actually is

### Evidence (`profile-introspection.txt`)

```
PS> Get-Item C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input | Select FullName, LinkType, Target
FullName : C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input
LinkType : Junction
Target   : {E:\dev\dsh-attach-input}

PS> Get-Item E:\dev\dsh-attach-input | Select FullName, LinkType, Target
FullName : E:\dev\dsh-attach-input
LinkType :            # empty — a real directory, not a link
Target   : {}

PS> Get-Content C:\Users\me\.dsh\profiles\web\cordis.patch.yml | Select-String dsh-attach-input
  - node_modules/@org/dsh-attach-input  # link:E:\dev\dsh-attach-input (installed 2026-08-30)
```

Three independent facts agree:

1. `LinkType : Junction` — the profile's `node_modules\@org\dsh-attach-input` is a Windows directory junction (an NTFS reparse point), not a directory containing files.
2. `Target : {E:\dev\dsh-attach-input}` — any path operation that enters the junction is redirected to the repo. `C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input\lib\client.js` and `E:\dev\dsh-attach-input\lib\client.js` are **the same file record on the same volume**, addressed by two names.
3. The repo itself has an empty `LinkType` — it is the real directory, the end of the chain. There is no second copy further down.

The `cordis.patch.yml` comment `# link:E:\dev\dsh-attach-input (installed 2026-08-30)` is the install marker written by the installer (`dsh plugin add <path>` / `npm link`-style). It records the install mode in the profile composition: this row is a **link install**, not a registry dependency.

### What a Junction install means for deployment

| Install mode | Where the loaded bytes live | How a repo edit reaches the profile |
|---|---|---|
| Registry / copied dependency | `~/.dsh/profiles/<p>/node_modules/<pkg>/` — an independent physical copy | A new install/copy step: the copy must be refreshed (`npm i`, `dsh plugin add`, or a manual copy) |
| **Junction / link install (this case)** | The repo's own directory; the profile path is an alias | **Nothing to deploy.** Saving the file in the repo *is* the deployment; the plugin-upgrade reference records the same observation: "junction installs need no sync" (DSH-0.1.3-A1-07, `references/v0.1.3-alpha.1.md:289`) |

### Was copying repo files into the profile's node_modules EVER the right move?

**No.** For this install mode it is not merely redundant, it is incoherent:

- `Copy-Item E:\dev\dsh-attach-input\lib\*.js → C:\...\node_modules\@org\dsh-attach-input\lib\` resolves the destination through the junction and becomes `Copy-Item E:\dev\dsh-attach-input\lib\*.js → E:\dev\dsh-attach-input\lib\`. Source and destination are byte-identical files. There is no old copy to overwrite; the edit from step 1 was already the only version on disk.
- The only way such a copy could "succeed" is by a write-in-place or a truncate-and-rewrite of a file the host has open — which is exactly what Windows refused with EBUSY/IOException (sharing violation).

The maintainer's step 4 rested on a false premise ("the profile runs an installed copy"). The profile-introspection output in step 6 disproves that premise; it should have been collected before step 4 (see §5).

---

## 2. The two locks and their owners

There are two unrelated reasons the user saw stale behaviour, and neither has anything to do with the browser tab being open or closed.

### Lock A · the browser refresh showed nothing new — **the running dsh host**, not the browser

- Which process serves `client.js`: the browser does not read the plugin from disk. The **`dsh web` host process** serves the client bundle: it reads `lib/client.js` from the profile entry (the junction → the repo), assembles it into the client combo/boot manifest, and serves that over HTTP to the page. The browser only ever receives what the host hands it.
- What happened on the user's "refresh": the user refreshed the tab while the **host process started on 2026-08-30-era code was still running**. Node has the old `lib/index.js` (host half) loaded in memory, and the client-serving path hands out the client bundle the host assembled at boot (or from its in-memory module table). A browser refresh re-requests from the *same process*, so it gets the *same* old bundle. The maintainers' instruction was correct — "restart dsh web **and** hard-refresh" — but only the second half was performed.
- This is the plugin-upgrade "ghost host" case in the client plane: the process, not the disk, decides what is served (pre-flight §1.5: "Ask the process, not the disk"). The troubleshooting table records the same asymmetry: the client bundle is served fresh per request only *after* the host that assembled it has been restarted; the host half (routes, `index.js`) is fixed until the host restarts.

### Lock B · EBUSY on `Copy-Item`, even with no tab open — **the running dsh host** holds the lib files

- What holds the lib files open: the `dsh web` **Node host process**. It loaded `lib/index.js` as an ESM module at boot (Node keeps the module file open/mapped for the life of the process; on Windows this is a sharing lock that denies write/truncate/delete by other processes). It also holds `lib/client.js` open so it can serve the client bundle, and `package.json` for the manifest. All three are reported as "being used by another process" in the second `Copy-Item`.
- Why closing the tab did nothing: the browser tab is a *client* of the host process. It holds no handle on any file under `E:\dev\dsh-attach-input\lib\`. The owner of the handles is the host PID, which is still running. This is the documented Windows signature: "运行中的 dsh web 宿主进程持有已加载的宿主半/原生模块文件句柄 … 文件锁在宿主不在浏览器" (troubleshooting, EBUSY row) — "a browser refresh is not a host stop" (SKILL.md, global-upgrade section).
- Diagnostic that would have proven it in one line (read-only, safe):

  ```powershell
  # Which process holds the lib files open?
  Get-Process node,dsh -ErrorAction SilentlyContinue | Select Id,ProcessName,StartTime,Path
  # Or, with Sysinternals handle.exe / Resource Monitor > CPU > Associated Handles, search "dsh-attach-input".
  # Expected: one dsh host PID whose StartTime predates the step-1 edits.
  ```

  A host `StartTime` earlier than the edit time of `lib\client.js` is the ghost-host proof: the process predates the change, so it cannot possibly be serving it.

---

## 3. Why rename-aside destroyed the SOURCE directory, and the exact recovery

### Why both directories ended up with only `.old2`

The session (`copy-session.txt`):

```
PS> $dst = 'C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input\lib'
PS> Rename-Item ($dst + '\client.js') 'client.js.old2'
PS> Rename-Item ($dst + '\index.js')   'index.js.old2'
PS> Copy-Item 'E:\dev\dsh-attach-input\lib\client.js' ($dst + '\client.js')
Copy-Item : Cannot find path "E:\dev\dsh-attach-input\lib\client.js" because it does not exist.
PS> Get-ChildItem E:\dev\dsh-attach-input\lib     → client.js.old2, index.js.old2
PS> Get-ChildItem $dst                                → client.js.old2, index.js.old2
```

- The rename-aside trick assumes there are two physical copies: rename the *locked destination* aside (a rename is permitted on an open file on NTFS — it changes the directory entry, not the file's data or sharing mode), then write a *fresh* file under the original name from the *source* copy.
- With a junction, `$dst\client.js` **is** `E:\dev\dsh-attach-input\lib\client.js`. `Rename-Item` went through the reparse point and renamed the one and only physical file. The "source" `E:\dev\dsh-attach-input\lib\client.js` that the subsequent `Copy-Item` wanted to read no longer existed — because the operation had just renamed it. Hence "source does not exist".
- Both `Get-ChildItem` listings show the same two files because they are the same directory listed via two paths. There was never a second copy; the trick's premise (destination ≠ source) was false for this install mode.
- Important: the data is intact. Rename does not alter file contents. `client.js.old2` *is* the edited hover-preview client, `index.js.old2` *is* the edited host half. The plugin is broken only because `package.json`'s `main`/entry and the client bundle lookup point at `index.js` / `client.js`, which no longer exist under those names.

### Exact recovery from the current state

Precondition: know the install mode first (§5) — in this case the junction means **one** rename restores both paths at once; do not touch the profile path separately, it is the same directory.

Ordered steps (all read-only until step 2; execute from an **external** PowerShell, not from inside a dsh session):

1. **Stop the host first** (it holds `index.js.old2`/`client.js.old2` open under the old names; a rename while the host runs is permitted, but the host will then fail on its next read of its now-missing module). Fully stop every `dsh` process:

   ```powershell
   Get-Process dsh,node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*dsh*' -or $_.CommandLine -like '*dsh*' } | Stop-Process
   # Verify nothing still holds the files:
   Get-Process node,dsh -ErrorAction SilentlyContinue   # expect none
   ```

   A browser tab closing is **not** part of this step; it never was the lock owner.

2. **Restore the original names** (one directory, both paths follow):

   ```powershell
   cd E:\dev\dsh-attach-input\lib
   Rename-Item .\client.js.old2 client.js
   Rename-Item .\index.js.old2   index.js
   Get-ChildItem            # expect: client.js, index.js (+ anything else that was there before)
   # Confirm via the profile path that the junction still points here and sees the same files:
   Get-ChildItem C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input\lib   # identical listing
   ```

   Do not delete `.old2` files before the rename succeeds; if a `Rename-Item` is refused, the host is still running — return to step 1.

3. **Verify syntax before activating** (a lib-only plugin has no build step, so a syntax check is the only static gate):

   ```powershell
   node --check E:\dev\dsh-attach-input\lib\index.js
   node --check E:\dev\dsh-attach-input\lib\client.js
   ```

   For `client.js`, note it registers through `window.__ModuleLoader__.load({ id, factory })` and must not contain top-level ESM `import` — one raw ESM token fails the whole classic-`<script>` combo and **zero** client plugins register (troubleshooting row "Failed to load plugins"). `node --check` passes on ESM, so also grep for a top-level `^import ` / `^export ` and confirm the file is the loader-bundle form. Check the registration id equals the `name` in `package.json` (`@org/dsh-attach-input`), otherwise the host asserts `loaded without registering "<id>"`.

   Also confirm the manifest entry still resolves: `Get-Content E:\dev\dsh-attach-input\package.json | Select-String '"main"|"exports"|"dsh"'` and that the referenced files exist under their original names.

4. **Activate** — restart `dsh web` (external terminal), then hard-refresh the browser, then verify per §4. The host must read `index.js` fresh; the user's tab must fetch a fresh client bundle.

Rollback note: because rename is content-preserving, steps 2–3 are fully reversible (`client.js` → `client.js.old2`) if the host fails to start for an unrelated reason; the only state to preserve is the `.old2` pair until step 3 passes.

---

## 4. Complete, ordered activation procedure for a link-installed, lib-only Web plugin

Context: both halves changed — `client.js` (Web Client plane: hover preview) and `index.js` (Host plane: new read-only route). The two planes have different refresh semantics, which is why a partial procedure (refresh only) shows nothing.

| # | Step | Why |
|---|---|---|
| 0 | **Pre-flight**: confirm install mode (`Get-Item <profile entry> \| Select LinkType,Target`; read the `cordis.patch.yml` marker). If `LinkType` is `Junction`/`SymbolicLink`, there is **no copy step** — stop planning one. | Prevents the §1 mistake and the §3 accident. |
| 1 | Edit `lib/client.js` / `lib/index.js` in the repo. Saving is deploying. | Repo tree is the installed tree. |
| 2 | **Static check**: `node --check` both files; grep `client.js` for raw top-level ESM; check the registration id vs `package.json` `name`. | Lib-only: no build, so this is the only compile gate. Do it *before* the host is down so the outage window is minimal. |
| 3 | **Fully stop the `dsh web` host process** (every dsh PID). Not a refresh, not a tab close. The host holds `index.js` (loaded ESM module), `client.js` (bundle source), and possibly native addons open. | The host half is bound at `apply()` time; routes registered from a closure keep the old whitelist until the process restarts (troubleshooting: "宿主半在 apply 时一次性注册路由 … 运行中的进程要等宿主重启才换新"). Also releases all file handles. |
| 4 | Restart `dsh web` from an external terminal (same profile: `--profile web`). | Loads the new `index.js`; assembles a fresh client combo including the new `client.js`. |
| 5 | Confirm the host actually started on the new code: check the startup log for the plugin entry activating (`web boot: N entries did not activate` must be absent; no `waiting for service`); hit the new host route once (the read-only route added in `index.js`) — expect the new behaviour, not 404. | Host-plane proof. If the new route 404s while old routes are 200, the running host predates the change — a stale process, not a code bug. |
| 6 | **Hard refresh the browser (cache bypass)** — Ctrl+F5 / Ctrl+Shift+R / DevTools "Empty cache and hard reload". If a service worker or an aggressive HTTP cache is in play, also close and reopen the tab *after* the host restart. | Why a plain refresh is insufficient: the browser may satisfy `client.js` (and the combo URL) from its HTTP cache / memory cache if the host sends cacheable headers or an unchanged ETag/URL for the bundle. The host serves the client bundle per request, but the *browser* decides whether to re-request. A hard refresh forces a network fetch with `Cache-Control: no-cache`, so the new bundle is pulled from the restarted host. (The troubleshooting row notes the asymmetric update plane: client bundle is re-pulled on refresh only when the browser actually re-requests; the host half never is.) |
| 7 | **Verify the new client code actually loaded** — do not accept "the page loaded" as proof: | The only trustworthy proof is a marker you control. |
| 7a | In DevTools → Network, filter the client bundle / combo request; confirm status 200 with the request made **after** the host restart time (not "(from disk cache)" / "(from memory cache)"). | Proves the bytes came from the restarted host, not the browser cache. |
| 7b | In DevTools → Console/Sources, search the loaded bundle for a string that exists **only** in the new `client.js` (e.g. the hover-preview's CSS class, a new `data-*` attribute, a log line). Expect a hit. | Proves the new code is in the served bundle. |
| 7c | Execute the core path: attach an image, hover it, observe the preview; and in the plugin's slot registration (e.g. `ctx.slots.register`) confirm no `slot ... is not declared` error. | Behaviour proof (skill validation layer 5: "execute one core plugin path"). |
| 7d | Optional cross-check: `Get-Process` the host `StartTime` is after the edit timestamp of `lib\index.js` — the inverse of the ghost-host check. | Ties the served bytes to a post-edit process. |

Which processes must restart — summary:

- **Host (`dsh web`)**: must be **fully stopped and restarted**. Both the host half (`index.js`) and the client bundle it serves are fixed at process start; no browser action substitutes.
- **Browser**: does not need to be closed, but the **page must hard-refresh (cache bypass)** after the host restart. Closing the tab alone changes nothing on the host and does not release file locks.

Why the browser can still show stale code *after* the host restarted: the host restarted in step 4 is necessary but not sufficient — the tab still holds the old bundle in its JS heap until it reloads, and a *soft* reload may be served from the browser's HTTP/memory cache. That is why the maintainers' original advice was "restart **and** hard-refresh", in that order, and why performing only the second half showed nothing.

---

## 5. Pre-flight: determine the install mode before touching any file

Run this **before** any copy, rename, or upgrade, on every plugin in the profile:

```powershell
$p = 'C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input'

# (a) Filesystem truth: is the profile entry a link?
Get-Item $p | Select-Object FullName, LinkType, Target, Attributes
#   LinkType : Junction / SymbolicLink  → LINK install; Target is the real location
#   LinkType : (empty), Target : {}      → real directory → COPIED install (registry/lockfile-owned)

# (b) Composition marker: how was it installed?
Get-Content C:\Users\me\.dsh\profiles\web\cordis.patch.yml | Select-String '<plugin-name>'
#   "# link:<path> (installed <date>)"     → link install (this case)
#   a bare `- node_modules/<pkg>` row with no link marker, and $p is a real directory → copied dependency

# (c) For a copied install: which version is physically there?
Get-Content "$p\package.json" | Select-String '"version"'
# (d) Cross-check the two paths are the same directory (link) or different (copy): compare
#     (Get-Item "$p\lib\client.js").Target / file index, or simply list both and compare hashes:
Get-FileHash "$p\lib\client.js", 'E:\dev\dsh-attach-input\lib\client.js'   # identical hashes AND a Junction ⇒ same file
```

Decision table:

| Observation | Install mode | Deployment action after a repo edit |
|---|---|---|
| `LinkType` = Junction/SymbolicLink, `Target` = repo path; patch row has `# link:` | **Link install** | None. Just restart the host + hard-refresh (§4). Never copy into `node_modules`. |
| `LinkType` empty, real directory; patch row bare; `package.json` version matches a registry release | **Copied / registry dependency** | Reinstall (`npm i`/`pnpm`/`dsh plugin add`) with the host stopped, or bump the version — a manual `Copy-Item` is still the wrong tool; use the package manager that owns the lockfile (SKILL.md Mode B step 1). |
| Real directory with no lockfile row and no link marker | Ad-hoc copied install | Treat as copied; replace files **with the host stopped**; prefer converting to a link install for development. |

Why the generic "copy into node_modules" advice is actively harmful for link installs:

1. **It is a no-op at best**: source and destination are the same file, so there is nothing to update — the edit was already live on disk.
2. **It cannot succeed while the host runs**: the destination is a file the host holds open, so Windows returns EBUSY/sharing violation. It teaches the maintainer the wrong lesson ("the profile has a separate copy I can't reach") and invites escalation.
3. **Its escalation (rename-aside) destroys the only copy**: the trick is designed for "locked destination, separate source". With a junction the "source" *is* the destination, so renaming aside removes the file the next step intends to copy from — exactly the `Cannot find path` in the session — leaving both paths (one directory) without entry files. The troubleshooting table summarises this verbatim: "rename 穿过 junction 重命名的是唯一源文件".
4. **It hides the real fix**: the user's symptom was a stale **host process**, which needs a host restart, not a file copy. Every minute spent copying was a minute not restarting.

Correct habit: the install mode is a property of the *profile*, read from the profile (`LinkType`/`Target`, `cordis.patch.yml` marker) — never inferred from the user's symptom or from how plugins were installed on another machine. Record it alongside source identity and installation identity as the skill's "Shared read-only preparation" step 2 requires ("registry package, Git checkout, workspace/junction, or copied install").

---

## Validation performed for this report

- Read-only inspection of the three fixture files and the plugin-upgrade skill references.
- No files under `fixture/`, `skills/`, the profile, or the repo were read-modified or executed; no install, rename, or process stop was run. The recovery and activation procedures above are instructions for the maintainer to execute from an external terminal.

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full: mode selection, global-upgrade host-lock discipline, shared read-only preparation incl. install-track identity, validation layers)
- `skills/plugin-upgrade/references/troubleshooting.md` (EBUSY/host-lock row, link/junction EBUSY + rename-aside row, stale-host update-plane row, client-bundle ESM combo row)
- `skills/plugin-upgrade/references/pre-flight.md` (§0 install-track inventory, §1.5 ghost host: "ask the process, not the disk")
- `skills/plugin-upgrade/references/v0.1.3-alpha.1.md` lines 270–291 (DSH-0.1.3-A1-07: "junction installs need no sync")
- `skills/plugin-upgrade/references/v0.1.5-alpha.1.md` (grep only: client-bundle loading touchpoint line 721)
