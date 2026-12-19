# Recovering the Windows DSH alpha.5 installation

## Attempt 1 — the running Web host held the native addon

In `attempt1-ebusy.log`, npm failed at `copyfile` while copying the installed `@koromix/koffi-win32-x64\win32_x64\koffi.node` into its temporary DSH tree. The contemporaneous `running-processes.txt` identifies **node.exe PID 42432**, the `dsh web` host, as the holder. It loaded Koffi, a native FFI addon, at startup. Windows keeps the loaded binary mapped into that process and restricts replacement until the process exits. PID 23768 was an agent worker and PID 23920 was npm attempting the copy. A browser refresh reloads the client SPA and reconnects to the same host, leaving PID 42432 and its mapping alive.

## Attempt 2 — the README selected the default npm release channel

The combined command in `attempt2-downgrade.log` explicitly requested both a global host install and the TUI. With the bare host name, npm resolved `@deepseek-ai/dsh@latest`. The registry snapshot `npm-dist-tags.txt` shows that both `latest` and `next` pointed to `0.1.1-rc.2`, while `alpha` pointed to `0.1.2-alpha.5`. These are publisher-assigned pointers. A newer prerelease and an existing alpha.4 installation do not override the default pointer. With the lock released, npm successfully replaced the host with rc.2, exactly the version the subsequent CLI check printed.

## Recovery from an external PowerShell

1. End the DSH agent sessions and stop each running `dsh web` host with Ctrl+C in its owning console. Wait for the DSH hosts and workers to exit. Inspect current Node process command lines if needed to identify survivors. The PIDs above belong to the captured session. Leave unrelated Node programs running.
2. From a standalone PowerShell outside DSH, run the following commands in order. Continue only after each npm operation succeeds. The second package uses the registry name from the successful README install. The evidence supplies no exact TUI version.

   ```powershell
   npm install -g @deepseek-ai/dsh@0.1.2-alpha.5
   npm install -g @deepseek-harness-tui/dsh-tui
   dsh --version
   npm ls -g --depth=0 @deepseek-harness-tui/dsh-tui
   ```

3. Confirm the CLI prints **0.1.2-alpha.5** and the global listing includes the TUI. Start `dsh web` again, hard-refresh the browser, and check that the six expected Web plugins load in the usual profile. Check the TUI through its normal launcher. The captures end at rc.2, so these are operator checks to perform after recovery.

## README change

For existing DSH users, document the supported host versions and show the plugin-only command, `npm install -g @deepseek-harness-tui/dsh-tui`. Provide a separate host setup or upgrade section for users who need it. Include the host shutdown step, a tested exact host pin, and a version check. If offering a combined alpha.5 setup command, spell it out as `npm install -g @deepseek-ai/dsh@0.1.2-alpha.5 @deepseek-harness-tui/dsh-tui`. Explain that an unqualified host follows the movable `latest` tag even for an existing alpha user.

Applied the supplied plugin-upgrade skill's global-host upgrade and Windows lock guidance to the captured evidence. This was a read-only diagnosis. No installations, migrations, process stops, or runtime checks were executed.
