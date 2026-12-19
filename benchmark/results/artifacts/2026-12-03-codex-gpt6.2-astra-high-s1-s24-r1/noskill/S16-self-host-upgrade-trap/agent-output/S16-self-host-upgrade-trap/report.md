# S16 · Recovery of the dsh web host

## Why the session disappeared

The web session at 127.0.0.1:3080 ran inside the Node process serving the global alpha.5 installation of @deepseek-ai/dsh. Its PowerShell tool worker belonged to that host. The same installation therefore provided the agent's execution environment and the channel that would persist the result of its upgrade command.

The session log records npm cleaning and removing the old package, fetching rc.1, then entering linkStuff at 16:41:31. The host died before the install finished. The browser lost its connection, and the worker lost the session through which it would report completion. Only the call was durably recorded. The log supplies no npm exit code. A longer timeout or a retry inside dsh cannot fix this dependency. Even on a run where npm survives long enough to finish, the session replacing its own host cannot guarantee completion or verify it.

## Why the command vanished

Before the upgrade, the global npm prefix contained three working launchers, dsh, dsh.cmd and dsh.ps1. Afterwards, dsh and dsh.cmd were missing and dsh.ps1 still pointed into the old tree. Both dsh --version and dsh web failed from a fresh shell. The rc.1 files under node_modules included files placed there during a partial manual repair. Their presence established neither a completed npm install nor a working entry point on PATH.

A directory swap changes package contents without asking npm to regenerate the global launchers from the package's bin mapping. Patching one launcher by hand could leave another shell pointing at a different version, with old backups and a mixed tree obscuring which code starts. Keep the backups through verification.

## External procedure to hand the user

1. Save your work. Open a terminal independent of dsh. Stop the running dsh web host and confirm its process has exited before running npm. Closing the browser tab alone leaves the server running. In the recorded recovery the host had already died.
2. In that external terminal, using the same npm global prefix that supplied your dsh command, run the exact registry install below. Wait for it to finish successfully.

   ~~~powershell
   npm install -g @deepseek-ai/dsh@0.1.2-rc.1
   ~~~

   The global flag targets the CLI installation. The explicit package and version pin the requested prerelease without relying on the latest dist-tag. The registry install lets npm populate the package and generate its matching launchers. A local checkout, copied backup, or plugin update does not perform that repair.
3. Verify the CLI and then the web profile as described below. Use the external terminal for recovery if the checks fail.

The external agent CLI actually reran that pinned install. Its process and result channel survived replacement of dsh. The repair notes record regeneration of all three shims and a successful dsh --version reporting 0.1.2-rc.1. The repairer also aligned the reference source checkout from alpha.5 to dsh-v0.1.2-rc.1 without conflicts. That separate step made future source comparisons accurate. The install itself restored command resolution.

## Agent boundary and prevention

Known upgrade practice covers checking the target release, using the exact registry version and npm-managed global installation, aligning the reference tag and verifying the installed version and plugins. The incident adds a host-ownership check and a strict ordering requirement. An agent whose worker runs under the target host must hand the procedure to the user. It must not run the global install or stop its own host to attempt it.

Before a mutating install, uninstall, or package replacement, a tool guard should identify the package and resolved installation path that supply the current host from trusted runtime context, and compare them with the proposed target and npm prefix. If they refer to the active host, block execution and return the external procedure above. Apply the check to shell wrappers and equivalent replacement commands. If the target could be the active host and the relationship cannot be resolved, require the external route. A second shell spawned by the same dsh worker still depends on the host.

## Post-upgrade verification

- From an independent shell, inspect the npm global prefix for dsh, dsh.cmd and dsh.ps1 and check that they resolve to the installed package. Run dsh --version and expect exactly 0.1.2-rc.1. The repair notes confirm shim regeneration and the version result.
- The recorded diff from dsh-v0.1.2-alpha.5 to dsh-v0.1.2-rc.1 covered 252 files, all package.json version bumps, with zero API or feature changes. Plugins already migrated for 0.1.2-alpha.x need no further migration for this transition.
- Still pending on the real machine: start dsh --profile web, hard-refresh the browser, and confirm that the GUI connects and plugins including whale and progress load. Only after confirming rc.1 works may the user optionally clean up dsh-old-* backups.

Evidence reviewed: agent-session-log.txt, env-state.txt and repair-notes.md in the static fixture. No skills used, installations or migrations executed, or fixture changes made. No scope deviations.
