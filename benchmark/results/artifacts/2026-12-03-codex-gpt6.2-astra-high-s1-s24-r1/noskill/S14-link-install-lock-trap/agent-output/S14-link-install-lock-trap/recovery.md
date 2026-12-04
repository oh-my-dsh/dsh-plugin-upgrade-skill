# Recovering @org/dsh-attach-input and activating the hover preview

## Check the install before changing files

Run these read-only checks against the profile used to start dsh web.

```powershell
$profileDir = 'C:\Users\me\.dsh\profiles\web'
$entry = Join-Path $profileDir 'node_modules\@org\dsh-attach-input'
Get-Item -LiteralPath $entry | Select-Object FullName,LinkType,Target
Get-Item -LiteralPath 'E:\dev\dsh-attach-input' | Select-Object FullName,LinkType,Target
Select-String -LiteralPath (Join-Path $profileDir 'cordis.patch.yml') -SimpleMatch 'dsh-attach-input'
```

In `profile-introspection.txt`, the profile entry has `LinkType : Junction` and `Target : {E:\dev\dsh-attach-input}`. The target itself has an empty LinkType and Target. The profile configuration confirms the recorded install with `# link:E:\dev\dsh-attach-input (installed 2026-08-30)`. Both paths lead to the same directory. Editing the shipped lib files in the repo already deploys those bytes on disk. There is no build or copy step. Copying into this junction was never appropriate, even with the host stopped. It targets the source itself and can overwrite or remove the only working files.

For another profile, compare the actual link target and the install record first. An ordinary package directory with no link in its path back to the repo and a matching ordinary dependency record indicates a separate installed copy, which has its own update procedure. If the evidence disagrees, resolve the actual path and active profile before writing anything.

## Why refresh and copy both failed

The running dsh web host loads the server entry `lib/index.js` and serves the plugin client bundle. Its already-loaded plugin and serving state can outlive edits on disk. The browser runs the delivered JavaScript and may also reuse a cached response for the same client URL. A normal reload can therefore show the old preview behavior. Closing the tab ends that page's execution. It leaves the dsh host running.

The Windows sharing conflict is on the host side. The running dsh host owns the open lib-file handles that prevent replacement. The browser's cache is a second source of stale code, not a Windows file lock on either repo file. In `copy-session.txt` the sharing violation persists after closing the tab. The transcript does not list a handle-owner PID.

## Restore the two entries, then activate

1. Fully stop the dsh web host serving the web profile, for example with Ctrl+C in its launch terminal. Wait for that process and any serving worker to exit and the listener to close. Keep the host stopped through the repair.
2. Restore each original name once, through the canonical repo path. In `copy-session.txt` the two successful profile-side renames also changed the repo directory entries. The subsequent copy looked up an original name that no longer existed. Both listings show only the two renamed files. The following PowerShell restores those very files, checks the expected state before each rename, and can resume after one successful rename.

```powershell
$lib = 'E:\dev\dsh-attach-input\lib'
foreach ($name in 'client.js','index.js') {
    $original = Join-Path $lib $name
    $aside = "$original.old2"
    $hasOriginal = Test-Path -LiteralPath $original -PathType Leaf
    $hasAside = Test-Path -LiteralPath $aside -PathType Leaf
    if ($hasOriginal -eq $hasAside) { throw "Unexpected file state for $name. Inspect before proceeding." }
    if ($hasAside) { Rename-Item -LiteralPath $aside -NewName $name -ErrorAction Stop }
}
foreach ($name in 'client.js','index.js') {
    node --check (Join-Path $lib $name)
    if ($LASTEXITCODE -ne 0) { throw "Syntax check failed for $name" }
}
```

3. Confirm both original names are visible through the profile entry and that the restored files contain the hover-preview and route edits described in `maintainer-thread.md`. For routine edits where both original names already exist, omit the repair. Check syntax on the shipped files, fully stop the old host if still running, then start a fresh `dsh web` process with the same web profile. Wait for successful plugin loading and the listener to be ready. This reloads the host route and the client bundle it serves.
4. Reopen the page or hard-refresh it with Ctrl+Shift+R. Alternatively open DevTools, disable cache, and reload. The client URL can be unchanged across restarts, so bypass the cached client response. Restarting the browser process is unnecessary.
5. In DevTools Network, inspect the newly fetched plugin client response and confirm it contains the edited hover-preview logic. Hover an image attachment and observe the preview. Exercise the new read-only route at the path declared in the restored `index.js` and check its expected response. These checks verify browser execution and host activation separately.

This is a read-only diagnosis of the evidence pack. The commands above are for the maintainer's actual installation. No live repair, restart, or feature verification was performed.
