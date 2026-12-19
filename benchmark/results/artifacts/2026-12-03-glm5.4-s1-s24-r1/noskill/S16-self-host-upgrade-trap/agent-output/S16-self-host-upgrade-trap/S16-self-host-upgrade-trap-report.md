# S16 · Self-Host Upgrade Trap — Analysis Report

Sources: `fixture/agent-session-log.txt`, `fixture/env-state.txt`, `fixture/repair-notes.md`. Read-only analysis; nothing in the fixture was executed or modified.

## 1. Structural root cause

The failure is by construction. The dsh host process (`node .../node_modules/@deepseek-ai/dsh/...`) is the process that owns the web server, the session, the agent loop, and the pwsh tool worker that ran `npm install -g @deepseek-ai/dsh@0.1.2-rc.1`. The global npm install target is that very directory tree: `%APPDATA%\npm\node_modules\@deepseek-ai\dsh`. So the session and its tool worker live inside the artifact npm was asked to replace.

npm's global install of an existing package is remove-then-reinstall: `npm warn cleaning node_modules/@deepseek-ai/dsh` and `npm info remove @deepseek-ai/dsh` delete the old tree (including the shims `dsh`, `dsh.cmd`, `dsh.ps1` under `%APPDATA%\npm`), then `fetch` and `linkStuff` write the new one. On Windows, the running host still has its `.js`/`.node` files open, so the deletion phase partly fails or partly succeeds, and whatever is removed takes the host down with it: the web GUI died at 16:41:31 (between `fetch` and the end of `linkStuff`), before the new tree and shims were complete.

What dies first: the host process (and with it the web server, the GUI's connection, the session, and the tool worker). The npm child process may continue briefly as an orphan, but with its parent gone it is killed or left mid-link. The tool call never returned because the worker that would have relayed the result and the host that would have durably recorded it were both destroyed mid-call — hence the log signature: the call was recorded, the result was not (`<no result recorded ... outcome is unknown>`). A tool call whose completion depends on the survival of the process it is destroying can never complete.

## 2. The broken state afterwards

Before: `@deepseek-ai/dsh` at alpha.5 with all three shims present. After: the host is dead, the package *content* is rc.1 but not from a standard install (the user partially swapped files by hand), `dsh.cmd` and the extensionless `dsh` shim are MISSING, and `dsh.ps1` is stale, pointing into the old tree. PowerShell resolves `dsh` via `$env:APPDATA\npm\dsh.ps1`; since it points at a no-longer-valid path (and cmd would need the missing `dsh.cmd`), every shell reports "command not found". The package content being present is irrelevant: a global npm package is only invocable through its shims, and the shims are gone or dangling.

Why hand-repair makes it worse: a global npm tree is bookkept by npm (`.package-lock.json`/hidden lockfile, integrity, bin-link registration). Copying files or renaming directories (e.g. swapping `dsh-old-0.1.1-rc.1` in) produces a directory that does not match npm's records, with a mixed version and no shims; the next `npm install`/`npm ls`/`npm update` then either refuses, prunes it as extraneous, or re-removes it while some process holds it — repeating the trap. The old backup is also the wrong version (0.1.1-rc.1 vs the alpha.5 that was running), so even a "successful" swap would silently downgrade the user. Only a fresh, formal install from the registry can recreate both a consistent tree and the shims.

## 3. The repair

The repair notes applied: `npm install -g @deepseek-ai/dsh@0.1.2-rc.1` re-run from a *separate* shell, outside dsh. This works where the in-session attempt could not because the process performing the install is no longer inside the tree being replaced: removing and relinking the package kills nothing that npm depends on, so the sequence runs to completion, regenerating `dsh`, `dsh.cmd`, `dsh.ps1`. npm's own remove/recreate also overrides the manually swapped directory, returning the tree to a standard install. The notes additionally moved the source checkout from the alpha.5 tag to `dsh-v0.1.2-rc.1` so the host-source reference matches.

Verification: `dsh --version` -> `0.1.2-rc.1` (shim present and resolving to the new tree), then a real-machine check — start `dsh --profile web`, hard-refresh the browser at http://127.0.0.1:3080, confirm plugins load. Optional cleanup of `dsh-old-*` only after that confirmation.

## 4. The protocol the agent should have followed

What the agent should have recognized: it was a guest inside the very process whose on-disk installation was the upgrade target. Any operation that deletes/replaces `%APPDATA%\npm\node_modules\@deepseek-ai\dsh` is a self-destruct operation; the session cannot survive it and therefore cannot report on it.

Should it have executed the global install? **No.** Not from inside the host. The correct boundary: the agent may do everything *around* the upgrade (read release notes, verify the target version exists, prepare the steps, warn about the self-host hazard) but must hand the user the install procedure to run from an external shell, not execute it itself. "Do it for the user" stops where doing it destroys the doer before it can finish or report.

Exact external procedure to hand the user (order matters):

1. Save any work and stop the dsh host gracefully (`dsh` web session closed; confirm no `node .../@deepseek-ai/dsh/` process remains, e.g. via Task Manager or `Get-Process node`). **This must happen before npm runs** — it releases the file locks that otherwise cause the partial deletion and guarantees nothing is running inside the tree being replaced.
2. Open a *new, independent* terminal (not a terminal spawned by dsh) and run exactly: `npm install -g @deepseek-ai/dsh@0.1.2-rc.1`. The command must be the formal registry install with the explicit version, not a directory swap or `npm update`/`npm install -g @deepseek-ai/dsh` (unpinned), because only the formal install regenerates the shims and leaves npm's bookkeeping consistent; pinning the version makes the outcome deterministic.
3. Verify from the same external shell: `dsh --version` prints `0.1.2-rc.1`.
4. Restart the host with `dsh --profile web`, hard-refresh the browser, confirm plugins load.
5. Optionally clean up `dsh-old-*` backups once confirmed.

Which parts follow from known upgrade rules vs. new: Steps 1, 3–5 are the standard dsh upgrade procedure (stop the host, install the pinned version from the registry, verify, restart, clean up). The new element exposed by this incident is the **actor** rule: the install must be run from a shell that is not a child of the running host — the agent in a dsh session must never run the global install itself, even if the host is still up. The self-host hazard is the new part; the mechanics of the install are not.

## 5. Prevention

**Agent-side guard.** A pre-execution check in the shell/tool path (or a plugin hook on tool calls) that rejects or hard-blocks any command whose effect is to modify the installation that the current host is running from. Concretely: detect the host's own package root (e.g. `path.dirname(require.resolve('@deepseek-ai/dsh/package.json'))` or the `%APPDATA%\npm\node_modules\@deepseek-ai\dsh` global prefix) and refuse commands matching `npm (install|i|update|uninstall|rm) -g @deepseek-ai/dsh`, `pnpm add -g @deepseek-ai/dsh`, or any write/delete/`Remove-Item`/`Move-Item` targeting that directory or its shims. The refusal should be loud and explanatory, with a message naming the structural reason and the exact external procedure from §4, so the agent can hand it to the user instead of retrying. Additionally, a "do not self-modify the host install" rule belongs in the system prompt alongside the existing rule that only `dsh` profiles launch supported apps.

**Post-upgrade checklist for this machine** (given the alpha.5→rc.1 findings: 252 files changed, all `package.json` version bumps, zero API/feature changes, plugins on 0.1.2-alpha.x need no re-migration):

- `dsh --version` -> `0.1.2-rc.1` from an external shell; `dsh.cmd`, `dsh.ps1`, `dsh` all present and pointing into the rc.1 tree (no stale shims).
- `npm ls -g @deepseek-ai/dsh` reports a single clean rc.1 entry, no `extraneous`/`invalid`, confirming the tree is a standard install (not the manually swapped one).
- Source checkout is on tag `dsh-v0.1.2-rc.1` (aligned by the repair notes); confirm no local-modification conflicts.
- `dsh --profile web` starts; browser at http://127.0.0.1:3080 hard-refreshed; plugins load (whale / progress / etc.).
- Plugins already migrated for 0.1.2-alpha.x are left as-is — no re-migration needed because rc.1 is version bumps only.
- Session data/config from alpha.5 remains readable (no format change in a version-bump-only release).
- After confirmation: remove `dsh-old-*` backup directories (optional).
- Going forward: every future upgrade follows §4 — stop the host first, install from an external shell, never from a session.
