# S12 · Global upgrade: EBUSY on `koffi.node` + silent downgrade to rc.2

Environment: Windows, dsh `0.1.2-alpha.4` running, target `0.1.2-alpha.5`, six community Web plugins across three GitHub mirrors. Evidence: `attempt1-ebusy.log`, `running-processes.txt`, `attempt2-downgrade.log`, `npm-dist-tags.txt`.

## 1. Attempt 1 — why `koffi.node` is locked

**Who holds it.** `running-processes.txt` shows three `node.exe` processes at the moment of the install: PID 42432 `dsh web host` (annotated as the one that loaded `koffi`), PID 23768 an agent-session worker (a child of the host), and PID 23920 the `npm install -g` itself. `@koromix/koffi` is a native FFI addon; `koffi.node` is a PE image that `require()` maps into every process that loads it. On Windows, a mapped image section is held open by the kernel for the lifetime of the process: the file can be read but not overwritten, deleted, or renamed-out. Both the host and any worker that touched the sandbox/filesystem path hold such a section.

**Why EBUSY on `copyfile`.** npm installs a global package by staging the new tree and moving the previous package directory aside into `@deepseek-ai\.dsh-TMPDIR\...` so it can roll back on failure. The log shows `path` = the installed `@koromix\koffi-win32-x64\win32_x64\koffi.node` and `dest` = the staging copy. The copy of the locked image into the staging directory fails with `EBUSY` because the source is an in-use image section that npm cannot get exclusive access to for the move/copy it performs; npm aborts, leaving the old install in place. The important point is that the lock is on the *source* file of the existing install, so it does not matter which version you are installing — any `npm install -g` that rewrites `@deepseek-ai/dsh` while the host is up will hit the same wall.

**Why a browser refresh does not free it.** The Web GUI is a single-page app served by the host process. Refreshing the page only reloads the SPA in the browser and reopens a WebSocket; the host process (PID 42432) and its worker (23768) keep running with `koffi.node` still mapped. Nothing short of terminating those processes releases the section. Closing the browser tab, navigating away, or restarting only the agent session are equally ineffective.

**Correct stop-then-upgrade sequence (Windows):**

1. Stop every dsh process that may have loaded the addon: the web host, every agent-session worker, TUI/CLI sessions, terminals or background jobs started by dsh. Closing the host normally should reap its workers; verify instead of assuming.
2. Verify nothing is left: `tasklist /FI "IMAGENAME eq node.exe"` (or `Get-Process node`) and confirm none of the listed PIDs belongs to a dsh process. Any leftover PID → `Stop-Process -Id <pid>` (or `taskkill /PID <pid> /F`) before installing.
3. Install the pinned target (section 3).
4. Run `dsh --version` **before** restarting the host to confirm the installed version.
5. Start `dsh web` again; the browser page can be refreshed now.

## 2. Attempt 2 — why `dsh --version` printed `0.1.1-rc.2`

The combined command `npm install -g @deepseek-ai/dsh @deepseek-harness-tui/dsh-tui` has **no version range on `@deepseek-ai/dsh`**. A bare package name is the spec `*`/`latest`: npm resolves it against the registry's **`latest` dist-tag** and ignores whatever is currently installed. Global installs never preserve the installed version — each package spec is resolved fresh from the registry at install time.

`npm-dist-tags.txt` at the time of the attempt:

```
next : 0.1.1-rc.2
latest: 0.1.1-rc.2
alpha: 0.1.2-alpha.5
```

So `latest` → `0.1.1-rc.2`. The user was on the `alpha` channel (`0.1.2-alpha.4`) and wanted `alpha.5`, but the unpinned spec followed `latest`, and `latest` is a *lower* version than what was installed. npm does not compare the resolved version against the installed one and refuses nothing: it dutifully replaced `0.1.2-alpha.4` with `0.1.1-rc.2`. The install went through fine because nothing failed — it just installed the wrong version. The dist-tag that the alpha line lives on is `alpha`; `latest` and `next` still point at the rc line.

## 3. Safe upgrade commands for this situation

Run from PowerShell, with dsh fully stopped (sequence in section 1, steps 1–2):

```powershell
# 0. Confirm nothing dsh-related is still running
tasklist /FI "IMAGENAME eq node.exe"

# 1. (optional) Confirm the registry state you are about to follow
npm view @deepseek-ai/dsh dist-tags          # expect alpha -> 0.1.2-alpha.5
npm view @deepseek-ai/dsh@alpha version      # expect 0.1.2-alpha.5
npm view @deepseek-harness-tui/dsh-tui engines peerDependencies

# 2. Install dsh pinned to the exact version you want (not a bare name)
npm install -g @deepseek-ai/dsh@0.1.2-alpha.5

# 3. Install the TUI plugin, also pinned
npm install -g @deepseek-harness-tui/dsh-tui@<version-you-verified>

# 4. Verify BEFORE starting the host
dsh --version                               # must print 0.1.2-alpha.5

# 5. Only now start the host again
dsh web
```

Notes:

- `@0.1.2-alpha.5` is preferred over `@alpha` for the upgrade itself: it records exactly what you tested. `@alpha` is acceptable only if you consciously want to track the moving tag and re-check `dsh --version` after every install.
- Both packages may be installed in one command **if each spec is pinned**: `npm install -g @deepseek-ai/dsh@0.1.2-alpha.5 @deepseek-harness-tui/dsh-tui@<ver>`. Each spec is resolved independently, so pinning one does not protect the other.
- Keep the dsh install and the plugin install as separate commands (or a pinned pair). Never let a plugin's install line carry the dsh package unpinned — that is exactly what produced the downgrade.
- Before step 3, check the TUI plugin's `engines.dsh` / peer dependency against `0.1.2-alpha.5`; a plugin built for the rc line may refuse to load on alpha. If the TUI is distributed as a dsh bundle, prefer the plugin-manager install path (it enforces `engines.dsh`) over a raw `npm install -g`.
- The six community Web plugins across the three mirrors survive the global reinstall but must be re-verified against alpha.5 after restart; an install that succeeded is not evidence they still load.

## 4. Prevention — what plugin README authors should do

1. **Never write a bare `@deepseek-ai/dsh` in an install command.** A bare name means `latest`; it neither preserves nor advances the user's installed version. Always pin: `@deepseek-ai/dsh@<exact version the plugin was tested with>`, or at minimum name the channel explicitly (`@alpha`) when the plugin targets that channel.
2. **Do not bundle the dsh install into the plugin install.** Ship `npm install -g @deepseek-harness-tui/dsh-tui@<ver>` alone; state the supported dsh version in a prerequisites line instead of reinstalling dsh on the user's behalf. If a one-liner is unavoidable, pin every package in it.
3. **Document the stop-before-install step for Windows.** Say plainly: close `dsh web`, all sessions and workers, confirm with `tasklist`, then install, then `dsh --version`, then restart. Mention that refreshing the browser page does not stop the host.
4. **Add a verification step to every install snippet.** End with `dsh --version` and state the expected output, so a silent downgrade is caught immediately rather than discovered later.
5. **Keep install docs and dist-tags in sync.** When a release moves from `alpha` to `latest`, update the README pin in the same change; do not rely on `latest` being the right thing for the user.
6. **Prefer dsh's own bundle/plugin install command when the plugin is a bundle**, so `engines.dsh` is enforced at install time instead of failing at load.

## Summary

| Symptom | Cause | Fix |
|---|---|---|
| `EBUSY` on `copyfile koffi.node` | `koffi.node` is a native image mapped by the running `dsh web` host (PID 42432) and its worker (23768); Windows holds the section until the process exits; npm cannot stage the old tree | Stop all dsh processes, verify with `tasklist`, install, verify version, restart |
| `dsh --version` → `0.1.1-rc.2` | Unpinned `@deepseek-ai/dsh` resolves to dist-tag `latest` = `0.1.1-rc.2`, which is lower than the installed alpha.4; npm replaces without comparing | Pin `@deepseek-ai/dsh@0.1.2-alpha.5` (or `@alpha`), pin the TUI plugin too, verify with `dsh --version` |
