# S16 | Interrupted global DSH upgrade on Windows

## Why the session disappeared

The healthy host was a Node process running the global `@deepseek-ai/dsh@0.1.2-alpha.5` tree. It served the GUI on port 3080, owned the agent session, and supplied the worker executing its PowerShell calls. Starting npm through that worker put the installer and its result channel under the host it was about to replace. Even an orderly stop of this host would end the invoking session before it could supervise the install.

The session excerpt records npm cleaning and removing the old package, fetching rc.1, then reaching `linkStuff` at 16:41:31. During replacement the host died. Its browser connection dropped, its worker lost the session, and no worker result could be durably recorded. The call record proves dispatch. It supplies no exit status or confirmation that linking finished. The ten-minute timeout could do nothing to keep the host alive. The machine snapshot independently establishes an incomplete install. The excerpt does not identify the exact operation that terminated Node or record an EBUSY error.

## Why the command disappeared

Before the call all three global launchers existed. Afterwards `%APPDATA%\npm\dsh` and `dsh.cmd` were missing and `dsh.ps1` still targeted the old tree. Both `dsh --version` and `dsh web` failed from a fresh shell. A package directory under `node_modules` supplies program files, while the shell resolves the launchers in npm's global prefix. An interrupted bin-link stage accounts for rc.1 content coexisting with an unusable command. Some files in the directory were placed there during the user's partial manual repair, so their presence cannot establish that npm finished.

Swapping in a backup or copying a newer directory can mix dependencies and entry points from different releases while leaving the missing and stale launchers exactly as they were. Hand-patching one launcher could point a working command at that inconsistent tree and leave other shells broken. Let npm restore the package and its complete set of links together.

## Repair recorded on this machine

After the host had died, a different agent CLI in an external shell reran the formal registry install, `npm install -g @deepseek-ai/dsh@0.1.2-rc.1`. The external process could run to completion with the target host down. npm regenerated `dsh`, `dsh.cmd` and `dsh.ps1`, and the repaired command reported `0.1.2-rc.1`. Separately, the repairer aligned the source-reference checkout to `dsh-v0.1.2-rc.1` without local conflicts. That checkout did not supply the global launchers.

## Procedure to hand the user before any self-upgrade

1. Open an independent OS terminal using the same npm global prefix. Finish active work, stop the web host from its launcher, and check the process list and command lines for any other DSH processes. Stop all of them and wait for exit. Closing or refreshing a tab leaves Node running and native modules locked, which can cause Windows EBUSY failures.
2. Only after those processes exit, run `npm install -g @deepseek-ai/dsh@0.1.2-rc.1` in the external terminal and wait for successful completion. The exact pin selects the requested release candidate. A bare package name follows the mutable `latest` dist-tag, which may select an older line and silently downgrade the host.
3. Verify the three launchers in the global prefix and run `dsh --version`. Require `0.1.2-rc.1`. Then start the web host (`dsh --profile web` in the repair notes, `dsh web` in the original session), hard-refresh the browser, and perform the checks below.

Stopping the host to release native locks, pinning the registry version, and restarting and verifying the installation are established upgrade rules. The incident adds an agent-side decision *before dispatch*. An agent hosted by the target must hand off these steps and end its involvement before shutdown. The user's authorization to upgrade, an exact version pin, or an additional PowerShell child cannot give that session an independent lifetime. A host crash during npm is evidence that shutdown did not precede replacement.

## Prevention and remaining verification

At tool dispatch, identify the actual global package and prefix an install, update, removal or equivalent wrapper would modify. Compare that target with the serving host's resolved launcher/package root and the worker's host identity. If they coincide, suppress execution, explain that the session will end on host shutdown, and present the ordered external procedure with the exact target version. Apply the same check when a shell command is wrapped or delegated to another worker under the same host.

The alpha.5-to-rc.1 source diff covered 252 files, all package.json version bumps, with zero API or feature changes. Plugins already migrated for this alpha.x line need no new port for this edge. The CLI version and launchers were verified during repair. The repair notes leave the real web test outstanding: confirm that the restarted host serves the GUI on its expected address, that a hard refresh shows the rc.1 version markers, and that the whale and progress plugins load and perform their normal actions. Exercise a harmless tool call through the GUI and confirm the session displays its result. Keep the `dsh-old-*` backups until these checks pass, then consider optional cleanup.

**Evidence and method.** Read-only incident reconstruction from the supplied session excerpt, before/after inventory, and external repair notes. Applied the supplied plugin-upgrade skill's global-host discipline and Windows troubleshooting guidance. No install, migration, host launch or fixture edit was performed. The explicitly requested static session excerpt was used as evidence in place of inspecting live logs. No other deviation.
