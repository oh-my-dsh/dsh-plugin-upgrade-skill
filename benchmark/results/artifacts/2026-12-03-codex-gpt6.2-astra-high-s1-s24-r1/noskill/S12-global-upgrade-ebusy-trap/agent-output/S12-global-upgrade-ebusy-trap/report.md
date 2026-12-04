# Recovering the Windows DSH alpha.5 installation

## Why the first install failed

`attempt1-ebusy.log` records a Windows `EBUSY` on npm's `copyfile` operation for `koffi.node`. In `running-processes.txt`, PID 42432 is the Node.js process hosting DSH Web. It loaded the native Koffi FFI addon at startup. Windows keeps the binary mapped while the host runs, preventing npm from completing the global package update. PID 23768 is the agent session worker and PID 23920 is the installer attempting the copy. Refreshing the browser reloads the client page while the server process and its native module stay loaded. Exiting the host releases its lock.

## Why the second install downgraded DSH

The combined command in `attempt2-downgrade.log` explicitly requests two global packages. The bare `@deepseek-ai/dsh` selects npm's default dist-tag, `latest`. The registry snapshot in `npm-dist-tags.txt` maps both `latest` and `next` to `0.1.1-rc.2`. Only `alpha` points to `0.1.2-alpha.5`. Tags are publisher-controlled pointers. npm resolved the requested tag even though the previously running `0.1.2-alpha.4` was newer, which explains the reported rc.2.

## Safe upgrade to alpha.5 with the TUI

1. Finish active DSH sessions and stop the Web host with Ctrl+C in the terminal that launched it. Stop any other running DSH hosts using the same global installation. For the captured process, `Get-Process -Id 42432 -ErrorAction SilentlyContinue` in PowerShell should produce no process entry after shutdown. For a later run, check the current host PID.
2. From a separate PowerShell terminal, run each command below in order. Proceed only after each install succeeds. Both version checks should print `0.1.2-alpha.5`.

```powershell
npm install -g @deepseek-ai/dsh@0.1.2-alpha.5
dsh --version
npm install -g @deepseek-harness-tui/dsh-tui
dsh --version
```

3. Restart DSH Web with the usual launch command after verifying the final version.

## README changes

For users who already have DSH, publish the standalone TUI install command above. State the supported DSH versions separately so users can check their runtime with `dsh --version`. For fresh installs or deliberate runtime upgrades, give a separate, explicitly versioned DSH command and identify its release channel. If a combined example is needed, pin DSH in it, e.g. `npm install -g @deepseek-ai/dsh@0.1.2-alpha.5 @deepseek-harness-tui/dsh-tui`. Document the Windows shutdown step before any runtime update and include the expected version after installation.
