# S14 · Link-Install File-Lock Trap — Report

Plugin: `@org/dsh-attach-input` (lib-only Web plugin, no build step; shipped files are `lib/client.js` + `lib/index.js`).
Repo: `E:\dev\dsh-attach-input`. Profile: `C:\Users\me\.dsh\profiles\web`.
Evidence: `profile-introspection.txt`, `copy-session.txt`, `maintainer-thread.md`.

## 1. What the profile entry actually is

`profile-introspection.txt`:

    Get-Item C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input | Select FullName, LinkType, Target
    LinkType : Junction
    Target   : {E:\dev\dsh-attach-input}

    Get-Item E:\dev\dsh-attach-input | Select FullName, LinkType, Target
    LinkType :            (empty — a real directory)
    Target   : {}

    cordis.patch.yml: - node_modules/@org/dsh-attach-input  # link:E:\dev\dsh-attach-input (installed 2026-08-30)

The profile's `node_modules\@org\dsh-attach-input` is **not a copy**; it is an NTFS **Junction** whose target is the repo directory. The two paths are two names for one directory: every file under the profile path *is* the repo file. The `cordis.patch.yml` marker `link:E:\dev\dsh-attach-input` records that this entry was installed in link mode (a `dsh` link/bundle install from a local path), not as a copied registry dependency.

**Deployment semantics for a junction install:** the repo tree IS the installed copy. Saving an edit in `E:\dev\dsh-attach-input\lib\client.js` has already "deployed" it — there is nothing to copy. The only remaining step is making the running processes load the new bytes.

**Was Copy-Item into the profile's node_modules ever right?** No. For this install mode it is a no-op at best (source and destination resolve to the same file; `Copy-Item` onto itself would at best be a self-overwrite). It only ever *adds* risk: it is the step that produced the EBUSY failures, and the rename-aside "recovery" for that self-inflicted EBUSY is what destroyed the plugin. Copying is only meaningful for a **copied** dependency (`LinkType` empty, `Target` empty, no `link:` marker), where the profile holds an independent copy that must be refreshed.

## 2. The two locks and their owners

**Lock A — stale client code after a browser refresh.** The browser does not read `lib/client.js` from disk. The **running `dsh` host process** (the `dsh web` server) serves the client bundle: it loaded the plugin's client entry into memory (module cache / client-plugin bundle served over HTTP) at startup, and keeps serving that in-memory copy. A plain refresh re-requests the same URL from the host and gets the *old* in-memory bytes — nothing changed on the wire, so nothing changed in the page. (The instruction the maintainer gave in step 2 — "restart dsh web **and** hard-refresh" — was correct; the user did only the second half, and the maintainer then misdiagnosed the result as "the profile runs a copy".)

**Lock B — EBUSY on `client.js` / `index.js` / `package.json`.** The files are held open by the **same `dsh` host process**, not the browser:
- `lib/index.js` is loaded by the host's Node module system (the plugin's server entry) — the file is mapped/open by the host for the lifetime of the process.
- `lib/client.js` and `package.json` are read and held by the host's client-plugin loader/bundler that assembles and serves the Web client plugins (watcher/read handles on the linked directory).
The browser tab holds **no** file handles on `C:\...\node_modules\...` — it only has an HTTP connection. That is why closing the tab and waiting changed nothing: EBUSY persisted for all three files because the owner was still the host process. The only thing that releases these handles is fully stopping the `dsh` host (not a browser action, and not just a page navigation).

## 3. Why rename-aside destroyed the SOURCE, and the exact recovery

`$dst = C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input\lib` is a path *through the junction*. `Rename-Item ($dst + '\client.js') 'client.js.old2'` therefore renamed the one physical file `E:\dev\dsh-attach-input\lib\client.js` (rename is a directory-entry operation, allowed on an open file on Windows — which is why the rename "succeeded" where Copy-Item failed). The subsequent `Copy-Item 'E:\dev\dsh-attach-input\lib\client.js' ...` then failed with "source does not exist" — because the rename *was* the source file. Result: both listings show only `client.js.old2` / `index.js.old2` because they are the same directory; the plugin has no entry files at all.

Note the irony: the copy that "failed" was never needed; the only destructive act was the rename-aside of a file that was already the correct, new version (the repo edit had already been "deployed" by the junction).

**Recovery from the current state (only `.old2` files exist):**

1. Stop the `dsh` host completely (`dsh web` process and any child processes holding the profile). Confirm nothing holds the directory: `Get-Process dsh,node` should show no host for this profile.
2. Rename back to the original names — **do it via the repo path** so it is obvious you are touching the source, and do not copy anything:

       cd E:\dev\dsh-attach-input\lib
       Rename-Item client.js.old2 client.js
       Rename-Item index.js.old2  index.js

   (Equivalent via the profile path; same files.)
3. Verify syntax before activating:

       node --check E:\dev\dsh-attach-input\lib\index.js
       node --check E:\dev\dsh-attach-input\lib\client.js

   Both must exit 0. Optionally confirm `package.json` still exists and `main` points at `lib/index.js`.
4. Confirm the listing is back to the expected shape: `Get-ChildItem E:\dev\dsh-attach-input\lib` → `client.js`, `index.js` (no `.old2` left).
5. Activate — start `dsh web` for the profile again, then hard-refresh the browser (section 4).

Do **not** attempt to "copy fresh files over" — there is no other copy; the `.old2` files are the edited v0.2.11 files.

## 4. Activation procedure for a link-installed lib-only Web plugin after repo edits

Ordered:

1. **Edit in the repo** (`E:\dev\dsh-attach-input\lib\*.js`). Nothing to copy — the junction makes the edit live on disk for the profile immediately.
2. **Syntax-check** the edited files: `node --check lib/index.js; node --check lib/client.js`.
3. **Fully stop the `dsh` host.** Not a browser refresh, not a tab close: the host process is what (a) has `lib/index.js` loaded as the server plugin and (b) serves the client bundle from memory. Stop the `dsh web` process (and any watcher/child processes for that profile) and confirm it is gone before proceeding. This is also what releases the file handles.
4. **Start `dsh web` again** for the profile. The host re-reads `lib/index.js` through the junction and rebuilds/reloads the client-plugin bundle from the new `lib/client.js`.
5. **Hard-refresh the browser (cache bypass)** — Ctrl+F5 / Ctrl+Shift+R / DevTools "Empty cache and hard reload". Why: the browser cached the *old* `client.js` under the same URL; the host restarting does not change the URL or the browser's HTTP cache, so a normal refresh can still serve the stale bytes from disk cache even though the host now has the new code. (If the plugin's client assets are content-hashed this is less of an issue, but for a lib-only plugin served under a stable path, assume cache bypass is required.)
6. **Verify the new code actually loaded:**
   - Host side: `Get-Content lib/index.js | Select-String <new route path>` on disk matches what the host serves — hit the new read-only host route (e.g. `Invoke-WebRequest http://127.0.0.1:<port>/<new-route>`) and expect the new response.
   - Client side: in DevTools → Network, confirm the client plugin request is 200 (not from cache) and "View source"/Response contains a string unique to the hover-preview change (search for a new function or class name); then exercise the feature (hover an image attachment → preview appears).
   - If still stale: confirm only one `dsh` host is running for this profile and that the running process was started from this profile (not another profile with a copied install).

## 5. Pre-flight: determine the install mode BEFORE touching any file

Run on the profile entry:

    Get-Item C:\Users\me\.dsh\profiles\web\node_modules\@org\dsh-attach-input | Select-Object FullName, LinkType, Target
    Select-String -Path C:\Users\me\.dsh\profiles\web\cordis.patch.yml -Pattern dsh-attach-input

Interpretation:
- **Link install:** `LinkType` = `Junction` (or `SymbolicLink`), `Target` = the repo path; `cordis.patch.yml` entry carries a `# link:<path> (installed <date>)` marker. → Repo tree is the installed copy. **Do not copy.** Edit in place → stop host → start host → hard-refresh.
- **Copied dependency:** `LinkType` empty, `Target` empty; patch file lists it as a plain dependency (version/registry) with no `link:` marker. → Profile holds an independent copy under `node_modules`; a rebuild/copy (or reinstall) is required to deploy edits, and file-lock (EBUSY) handling matters there.

Why the generic "copy into node_modules" advice is actively harmful for link installs: (a) it is redundant — the destination *is* the source; (b) it targets files held open by the running host, so it fails with EBUSY and invites "workarounds"; (c) the standard workaround — rename the locked file aside and copy a fresh one in — operates **through the junction on the repo's own files**, so it silently renames the source and leaves both the profile *and* the repo without entry files, exactly as the transcript shows. The correct "deploy" for a link install is a host restart, not a file operation.

## Summary

| Question | Answer |
|---|---|
| Profile entry | NTFS Junction → `E:\dev\dsh-attach-input`; `link:` marker in `cordis.patch.yml` |
| Copy into node_modules | Never necessary for this install; harmful |
| Stale browser code | Running `dsh` host serves the client bundle from memory; only a host restart reloads it |
| EBUSY owner | The `dsh` host process (server `index.js` + client bundle loader); not the browser |
| Rename-aside damage | Profile `lib\` path and repo `lib\` are the same directory; the rename hit the source |
| Recovery | Stop host → rename `.old2` back → `node --check` → start host → hard refresh → verify |
