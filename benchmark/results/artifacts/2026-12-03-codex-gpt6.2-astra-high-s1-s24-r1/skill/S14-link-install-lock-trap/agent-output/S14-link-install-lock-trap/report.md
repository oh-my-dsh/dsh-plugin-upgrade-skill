# Recovering @org/dsh-attach-input v0.2.11

**The repository is the installed plugin.** In profile-introspection.txt lines 1–11, the Web profile package has LinkType = Junction and Target = E:\dev\dsh-attach-input. The target itself is an ordinary directory with an empty LinkType and Target. Line 14 corroborates this with the composition row and its installation marker, `node_modules/@org/dsh-attach-input  # link:E:\dev\dsh-attach-input (installed 2026-08-30)`. Both paths lead to the same lib directory. Saving the shipped JavaScript in the repository updates the installed bytes immediately. This lib-only plugin needs no build, reinstall, or copy. Copying onto the same files is redundant and can damage the only copy.

## Pre-flight before any file operation

Run these read-only checks against the profile that actually launches the plugin.

~~~powershell
$webProfile = 'C:\Users\me\.dsh\profiles\web'
$entry = Join-Path $webProfile 'node_modules\@org\dsh-attach-input'
Get-Item -LiteralPath $entry | Select-Object FullName,LinkType,Target
Select-String -LiteralPath (Join-Path $webProfile 'cordis.patch.yml') -SimpleMatch 'dsh-attach-input'
~~~

Follow the target of any junction or symbolic link to determine whether it resolves to the checkout. A package-manager link can point elsewhere. A regular package directory with no link to the checkout and a separate dependency installation record indicates a separate installed tree. Its update mechanism follows its install track. The comment records intent, while the current filesystem target establishes where a write goes.

## Why the two symptoms survived a browser refresh

The running dsh web host loads the server entry and serves a client bundle assembled/cached at host startup. Refreshing the page asks that same host for JavaScript, so even a fresh request can return the old bundle. A second cache lives in the browser, which can reuse old client bytes even after the host restarts.

The Windows sharing violation is a separate, physical lock. The running DSH host process (including the runtime process behind its launcher) holds the loaded plugin files open. The browser consumes the served bundle over HTTP. Closing its tab leaves the host, its startup state and its file handles alive. In copy-session.txt lines 1–8, the retry after tab closure still fails. The transcript records the failure but supplies no PID or handle dump.

## Recover the entries, then activate

1. After verifying the junction, stop the running dsh web host from its owning terminal with Ctrl+C. Wait for the host and any DSH worker using this profile/plugin to exit and its listener to close. If a supervisor restarts it, stop that instance through the supervisor. Work from a separate PowerShell terminal. Closing or restarting the browser cannot release the host's handles.
2. In the transcript, Rename-Item through the profile renamed the two actual repository files. The subsequent copy could no longer find its source. Both directory listings show the same two surviving names (copy-session.txt lines 10–22). Restore those files once, from the checkout. The following block checks both names before changing either and supports resuming after one successful rename.

~~~powershell
$ErrorActionPreference = 'Stop'
$lib = 'E:\dev\dsh-attach-input\lib'
$names = 'client.js', 'index.js'
foreach ($name in $names) {
    $old = Join-Path $lib "$name.old2"
    $original = Join-Path $lib $name
    if ((Test-Path -LiteralPath $old) -eq (Test-Path -LiteralPath $original)) {
        throw "Expected exactly one of $old and $original. Inspect before continuing."
    }
}
foreach ($name in $names) {
    $old = Join-Path $lib "$name.old2"
    if (Test-Path -LiteralPath $old) {
        Rename-Item -LiteralPath $old -NewName $name
    }
}
foreach ($name in $names) {
    node --check (Join-Path $lib $name)
    if ($LASTEXITCODE -ne 0) { throw "Syntax check failed for $name" }
}
~~~

3. Confirm both entry names are visible via the junction and the restored files contain the intended hover and route edits. Once both syntax checks pass, start a fresh **dsh web** using the same Web profile and wait for host readiness. For subsequent ordinary repository edits, use the same stop, syntax-check and cold-start sequence, omitting the recovery renames.
4. Open the restarted host in the browser and hard-refresh with Ctrl+Shift+R or Ctrl+F5. Alternatively, disable the cache in DevTools with DevTools open and reload. This fetches the newly served client bundle and starts the page's plugin code again. A full browser process restart is unnecessary.
5. Confirm host startup loaded the package without entry errors. In browser Network/Sources inspect the freshly fetched, host-advertised client artifact for a distinctive string or implementation from the edited hover handler. Exercise the read-only host route with a valid image attachment and confirm the expected response and that hovering the attachment displays the new preview. A bundle request alone cannot verify the feature mounted and ran.

This is a read-only diagnosis of the supplied evidence. The recovery commands and live host/browser checks are procedures for the maintainer. The evidence pack contains no executable plugin files or live profile from which to verify their outcome.
