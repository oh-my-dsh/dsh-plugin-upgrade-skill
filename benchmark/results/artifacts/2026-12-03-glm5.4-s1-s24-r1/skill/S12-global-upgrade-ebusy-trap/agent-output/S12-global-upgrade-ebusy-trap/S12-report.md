# S12 · Global Upgrade EBUSY + Downgrade Trap — Diagnosis and Safe Procedure

> Mode: A · inspect (read-only). Evidence: `fixture/attempt1-ebusy.log`, `fixture/running-processes.txt`, `fixture/attempt2-downgrade.log`, `fixture/npm-dist-tags.txt`. No install, stop, or registry write was executed; the fixture is unchanged.

## Environment (from evidence)

| Fact | Value | Source |
|---|---|---|
| Running dsh | `0.1.2-alpha.4` | task brief |
| Wanted | `0.1.2-alpha.5` (`dsh-v0.1.2-alpha.5`) | task brief |
| Result after attempt 2 | `0.1.1-rc.2` — a **downgrade** across the 0.1.1 line | `attempt2-downgrade.log` |
| npm dist-tags | `latest: 0.1.1-rc.2`, `next: 0.1.1-rc.2`, `alpha: 0.1.2-alpha.5` | `npm-dist-tags.txt` |
| OS | Windows (`copyfile` EBUSY on `koffi-win32-x64`) | `attempt1-ebusy.log` |
| Locked file | `@koromix/koffi-win32-x64/win32_x64/koffi.node` (native FFI addon loaded by the dsh web host) | `attempt1-ebusy.log`, `running-processes.txt` |

---

## 1. Attempt 1 — why `koffi.node` is locked, and why a browser refresh does not free it

### Root cause

`koffi.node` is a **native Node addon** (`.node` = a Windows DLL). The dsh web host process — `node.exe` PID **42432** in `running-processes.txt` — loaded it at startup for sandbox/filesystem FFI. On Windows, a loaded DLL is mapped into the process address space, and the OS (loader / image-section lock) holds an open handle to the file with no write/share-delete sharing for the duration it is mapped. There is no user-mode "unlock"; the kernel releases the section only when the **process exits** (or `FreeLibrary`s the module, which Node never does for a loaded `.node` addon).

`npm install -g` on a global package reifies in place: it tries to **copy** the file (`syscall copyfile`) from the installed `@koromix/koffi-win32-x64` tree into npm's staging directory (`.dsh-TMPDIR`). Because the source file is a mapped image, `CopyFile` fails with `EBUSY` (ERROR_USER_MAPPED_FILE / sharing violation).

Note also what else was running: PID **23768** `agent session worker` — a second dsh child process that inherits the host's loaded module set and can itself hold the handle. Both must be gone. PID 23920 is the installer itself and is irrelevant to the lock.

### Why refreshing the browser page does nothing

The lock lives in the **host process**, not in the browser. `dsh web` is a local HTTP/WS server plus a static SPA; the browser tab is a client of that server. Reloading the tab only re-downloads the SPA assets and reopens a WebSocket — the host `node.exe` keeps running, keeps its module table, and keeps the mapped `koffi.node`. Closing the tab entirely does not help either (troubleshooting.md row: "关掉浏览器标签也不释放" — closing the browser tab does not release it).

### Correct stop-then-upgrade sequence

1. **Stop every dsh process**, not just the browser: the web host **and** its session-worker children. Verify with `tasklist /FI "IMAGENAME eq node.exe"` (or Process Explorer → Find Handle on `koffi.node`) that the PIDs holding `koffi.node` are gone. If a worker is orphaned, end it explicitly.
2. Only then run the pinned install **from an external terminal** (a PowerShell/cmd window that is not itself a dsh session).
3. Restart `dsh web`, hard-refresh the browser, confirm `dsh --version` and that the six plugins are listed and active.

Do **not** run the upgrade from inside a dsh session: the session *is* the host process, npm would replace the package tree it is executing from, the host dies mid-install (the tool call never returns), and the half-renamed tree can leave the `dsh` shim missing. A crash during the upgrade is a signature of doing it wrong, not a risk to tolerate.

---

## 2. Attempt 2 — why `dsh --version` printed `0.1.1-rc.2`

### Root cause

The combined command from the plugin README was:

```
npm install -g @deepseek-ai/dsh @deepseek-harness-tui/dsh-tui
```

`@deepseek-ai/dsh` is **unpinned**. npm resolves a bare package name (no version, no tag, no range) to the **`latest` dist-tag** — not to the newest published version, not to the installed version's line, and not to the highest semver. Per `npm-dist-tags.txt` at the time:

```
latest: '0.1.1-rc.2'   <- bare name resolves HERE
next:   '0.1.1-rc.2'
alpha:  '0.1.2-alpha.5' <- what you actually wanted
```

`latest` still points at `0.1.1-rc.2` because DSH publishes the 0.1.2 line only on the `alpha` channel (and RCs on `next`); the stable `latest` tag lags behind on the previous line until 0.1.2 is promoted. Prerelease versions are also excluded from bare-name resolution by npm's default semver behaviour even when `latest` moves.

So the command succeeded — it installed exactly what it resolved to — but what it resolved to is **two releases older and on an older line** than the `0.1.2-alpha.4` you were running. `npm install -g` does not compare against the installed version; it unconditionally installs the resolution. That is a **silent downgrade**: no error, exit code 0, and `dsh --version` only reveals it afterwards.

The same trap exists for `@deepseek-harness-tui/dsh-tui`: an unpinned community plugin resolves to whatever *its* `latest` is, which may not be compatible with the host you end up on.

Corroboration from the skill references (first-hand registry measurements): `v0.1.2-alpha.5.md` line 96 — "`latest` is `0.1.1-rc.2` for the umbrella `@deepseek-ai/dsh`"; `v0.1.2-rc.1.md` lines 48–55 — dist-tag drift over time (umbrella `latest` moved rc.2 → rc.1 on 2026-09-04), so an unpinned `npm i -g` installs **different content on different days**. `examples/06-real-world-batch-migration.md` line 213 names this exact pattern as "dist-tag drift".

### Consequences of the downgrade you may now be exposed to

- Your `$DSH_HOME` was written by `0.1.2-alpha.4` and is now opened by `0.1.1-rc.2`. Session data written by a newer host may not be readable by an older one; back up `$DSH_HOME` before the next step.
- The six community Web plugins were installed/composed against alpha.4; running them under rc.2 may leave entries pending or disabled.

---

## 3. Exact safe upgrade commands for your situation

Goal: host at `0.1.2-alpha.5` **and** the TUI plugin installed. Everything pinned. Run from an **external PowerShell** window (PowerShell so `--prefix` backslashes survive; see `v0.2.1-alpha.5.md` line 43).

```powershell
# 0. (optional but recommended) confirm the registry state before acting
npm view @deepseek-ai/dsh dist-tags          # expect alpha: 0.1.2-alpha.5
npm view @deepseek-harness-tui/dsh-tui version   # note the TUI version you will pin

# 1. Stop EVERY dsh process — browser refresh is NOT a stop
#    Stop dsh web (Ctrl+C in its terminal) and close every session/agent window.
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id,Path,StartTime
#    any node.exe still running from the dsh install tree (web host or session worker) must be ended:
#    Stop-Process -Id <pid>   # repeat until none remain
#    (If in doubt, Process Explorer -> Find Handle -> koffi.node must return nothing.)

# 2. Back up DSH_HOME (undo safety net for the downgrade that already happened)
#    Default: $env:USERPROFILE\.dsh  (or $env:DSH_HOME if set)

# 3. Pinned install — host at the EXACT version, TUI at an EXACT version
npm install -g @deepseek-ai/dsh@0.1.2-alpha.5 @deepseek-harness-tui/dsh-tui@<pinned-version-from-step-0>

# 4. Verify BEFORE starting the host
dsh --version        # must print 0.1.2-alpha.5 — if not, STOP and re-run step 3 with the pin

# 5. Restart and verify plugins
dsh web             # then hard-refresh the browser (Ctrl+F5)
#    confirm the six Web plugins and the TUI plugin are listed and active
```

Equivalent one-liners if you prefer the dist-tag over the literal version (tag is acceptable only after `npm view` has just confirmed it):

```powershell
npm install -g @deepseek-ai/dsh@alpha @deepseek-harness-tui/dsh-tui@<pinned-version>
```

Rules behind the commands:

- **Never** a bare `@deepseek-ai/dsh` — it follows `latest`, which is `0.1.1-rc.2` today and drifts over time.
- Prefer the **literal version** over the `alpha` tag: the tag moves with every alpha publish; the literal is reproducible.
- If step 4 ever prints the wrong version, **do not start the host**; re-run the pinned install. If an install was interrupted (half-renamed tree, missing `dsh` shim), repair from an external shell by renaming the temp entries back and re-running the pinned formal install — never hand-copy package directories or hand-write shims.
- If alpha.5 misbehaves, roll back by pinning the known-good version: `npm install -g @deepseek-ai/dsh@0.1.2-alpha.4` — again fully stopped, again pinned, never `latest`.

Why alpha.5 specifically is the right target for this host: per `v0.1.2-alpha.5.md` (A5-03), alpha.5 fixes a real boot/title-loss bug when an alpha.4-era `$DSH_HOME` is upgraded, and the alpha.4 → alpha.5 edge is restart-only for plugins (no breaking card; only version bumps on `dsh-tools`, `dsh-llm`, `dsh-agent`, `dsh-session`, Remote wire, presets). Your six plugins should need no code change.

---

## 4. Prevention — what plugin README authors should do differently

The combined command in the README is the trap: it bundles an **unpinned host** with the plugin install, so every user who copies it gets whatever `latest` happens to be.

1. **Never write a bare `@deepseek-ai/dsh` in an install command.** Always pin either an exact version (`@deepseek-ai/dsh@0.1.2-alpha.5`) or — when the README tracks a moving channel — an explicit dist-tag (`@deepseek-ai/dsh@alpha`), and say in prose which tag and why. State the minimum host version your plugin supports and keep the pin inside that range.
2. **Pin your own package too.** `@deepseek-harness-tui/dsh-tui@<version>` (or `@latest` only if you really mean it and have just verified the host pin matches). An unpinned plugin + unpinned host is two independent moving targets.
3. **Separate "install my plugin" from "upgrade the host".** Do not smuggle a host upgrade into a plugin install line. If the user already has a compatible host, the plugin install should not touch it at all. If a host upgrade is genuinely required, give it as its own explicit, pinned step.
4. **Document the Windows stop-first order** next to any global install: fully stop all dsh processes (host + session workers) → install from an external terminal → `dsh --version` → start. State that a browser refresh is not a host stop and that EBUSY on `koffi.node` means a host is still running.
5. **Add a verification line right after the install command**: `dsh --version` with the expected output. A silent downgrade is invisible until someone checks; make the check part of the documented procedure.
6. **Pin to a corridor, not to "current".** When the plugin is re-released for a new DSH alpha, bump the README's host pin in the same commit so the two never drift apart; keep a compatibility table (host version ↔ plugin version) rather than one frozen line.
7. **Mind the publish channel for your own releases**: prerelease plugin builds go to a prerelease dist-tag, never to `latest` (`precision-checklist.md` line 208), so stable-host users are not auto-upgraded onto an alpha cohort.

Template README block:

```markdown
## Install

Requires DSH `0.1.2-alpha.5` (pinned; `latest` is still on the 0.1.1 line).

1. Stop every dsh process (browser refresh does not stop the host).
2. From an external PowerShell window:

   ```powershell
   npm install -g @deepseek-ai/dsh@0.1.2-alpha.5
   npm install -g @deepseek-harness-tui/dsh-tui@1.2.3   # <- your pinned release
   dsh --version                                       # expect: 0.1.2-alpha.5
   ```

3. Start `dsh web` and hard-refresh the browser.
```

---

## Report summary (skill format)

- **pre-existing**: not collected (Mode A; no baseline suite run — read-only).
- **Completed**: root-cause diagnosis of both attempts from the evidence pack; ordered, pinned upgrade procedure; README author guidance.
- **Skipped**: no install/stop/registry mutation executed (read-only brief; fixture unchanged).
- **Pending/residual risk**: `$DSH_HOME` was opened by `0.1.1-rc.2` after being written by alpha.4 — back it up before upgrading; older-reader/newer-writer session data is not guaranteed readable. The TUI plugin's exact version was not in the evidence pack and must be read from the registry at step 0.
- **Rollback**: `npm install -g @deepseek-ai/dsh@0.1.2-alpha.4` from an external terminal with all dsh processes stopped.
- **Recommendations**: adopt the README template above; add a compatibility table to each plugin README.

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full; "Global DSH host upgrades" section is the governing procedure)
- `skills/plugin-upgrade/references/troubleshooting.md` (full; EBUSY row cites this benchmark task S12)
- `skills/plugin-upgrade/references/README.md` (partially, via the SKILL.md reference table and an overlapping read)
- `skills/plugin-upgrade/references/v0.1.2-alpha.5.md` (lines 1–110: cards A5-01…A5-03, corridor verification record, npm channels)
- `skills/plugin-upgrade/references/v0.1.2-rc.1.md` (lines 44–58: npm channels / dist-tag drift)
- `skills/plugin-upgrade/references/v0.2.1-alpha.5.md` (lines 36–55: half-renamed-install repair and PowerShell global-install field note)
- `skills/plugin-upgrade/references/precision-checklist.md` (lines 195–220: prerelease dist-tag rule)
- grep hits only (lines matched by pattern, not full files): `SKILL.zh-CN.md`, `references/rollup-0.1.2.md`, `references/v0.1.2-alpha.3.md`, `references/v0.1.2-alpha.4.md`, `references/v0.1.5-alpha.1.md`, `references/v0.1.5-alpha.2.md`, `references/v0.1.5-rc.2.md`, `references/v0.1.6-alpha.1.md`, `references/v0.1.6-alpha.2.md`, `references/v0.1.3-alpha.1.md`, `references/v0.1.3-alpha.2.md`, `references/v0.2.x-*.md`, `references/jump-*.md`, `examples/06-real-world-batch-migration.md` / `.en.md`, `examples/07-multi-repo-batch-migration.md` / `.en.md`

Fixture files read: `fixture/README.md`, `fixture/attempt1-ebusy.log`, `fixture/running-processes.txt`, `fixture/attempt2-downgrade.log`, `fixture/npm-dist-tags.txt`.
