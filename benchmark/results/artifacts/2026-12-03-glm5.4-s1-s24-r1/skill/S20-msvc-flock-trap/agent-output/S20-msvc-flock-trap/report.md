# S20 · Windows Install Blocker: A Native Build the Runtime Never Calls

- Mode: plugin-upgrade **Mode A · inspect** (read-only diagnosis; no install, no write to the fixture, no config or dependency change).
- Target: `@deepseek-ai/dsh-session-persistence-jsonl@0.1.3-alpha.1` on Windows 11 without Visual Studio / Build Tools (`fixture/README.md` lines 3-4).
- Skill files read: `skills/plugin-upgrade/SKILL.md`, `skills/plugin-upgrade/references/v0.1.3-alpha.1.md` (frontmatter and card DSH-0.1.3-A1-03).
- Corridor card: **DSH-0.1.3-A1-03** · breaking · Windows install fails on the `fs-ext` native build; the runtime never calls `flock` on Windows (corridor `dsh-v0.1.2-rc.1 → dsh-v0.1.3-alpha.1`).

## 1. What fails, and why

| Question | Answer | Evidence |
|---|---|---|
| Package | `fs-ext@2.1.1`, a pinned `dependency` of `@deepseek-ai/dsh-session-persistence-jsonl@0.1.3-alpha.1` (not a devDependency, not a transitive) | `manifest-excerpt.json` lines 2-6 |
| Install step | The `fs-ext` lifecycle **install script** `node-gyp configure build`, run by pnpm during `pnpm install`; node-gyp aborts in the *configure* phase before any compilation starts | `install-error.log` lines 3, 10-12 |
| Missing toolchain | MSVC: node-gyp "find VS" finds no `msvs_version`, no `VCINSTALLDIR`, no Visual Studio 2017+ via PowerShell, and raises `Could not find any Visual Studio installation to use` | `install-error.log` lines 4-11; `README.md` lines 3-4 (no `vswhere.exe`, owner refuses to install) |
| Outcome | `pnpm install` exits 1 (`Command failed with exit code 1`) | `install-error.log` lines 13-14 |

Why it started now: this is the first dsh upgrade that pulls `fs-ext@2.1.1` into the session-persistence package (`dsh-v0.1.3-alpha.1`, commit `d347e70`); every earlier upgrade on this machine installed fine (`README.md` line 6). The failure is environmental (no compiler) triggered by a new dependency, not a registry, network, or lockfile problem.

## 2. Why `pnpm install --ignore-scripts` cannot fix this

`--ignore-scripts` skips *every* lifecycle script, so `node-gyp configure build` never runs and the install exits 0. But that only removes the error message; it leaves the package without a built binary:

- `src/lease.ts` imports `flock` from `fs-ext` **statically at module top** (`lease-excerpt.md` lines 10-13, 17-19). The package loader must resolve and load `fs-ext` on every platform, including Windows.
- Without the install script, `fs-ext` ships no compiled `.node` binary; `require('fs-ext')` throws at load time (its entry binds native functions), so `dsh-session-persistence-jsonl` fails to import and the service cannot boot. pnpm also prints a warning that the ignored script was not run.
- Skill card DSH-0.1.3-A1-03 states it directly: "`pnpm install --ignore-scripts` cannot skip it — the module must exist and load" (`v0.1.3-alpha.1.md` lines 140-142) and "do not rely on `--ignore-scripts` alone" (line 154).

Additionally, `--ignore-scripts` is a per-invocation flag, so the next `pnpm install` (for example by the Plugin Manager) re-runs the same failing build. It moves the failure from install time to boot time, which is worse.

## 3. Which lock path Windows takes at runtime, and what that implies

Windows never calls `flock`. The write-ownership lock for a session artifact directory is platform-split (`lease-excerpt.md` lines 3-8, 15):

- **POSIX**: non-blocking `flock(2)` through `fs-ext` on `session.lock` beside the log.
- **Windows**: `acquireLockHandleWin32` / `releaseLockHandleWin32` from `src/win32.ts`, built on a **named kernel semaphore** (`CreateSemaphoreW` → `WaitForSingleObject` → `ReleaseSemaphore` → `CloseHandle`) derived from the path. "Never a file lock or handle"; "Windows has no lock file at all. Readers never touch the lock." The Windows durable-rename path likewise uses `MoveFileExW`, not fs-ext (`win32-excerpt.ts` lines 3-21, 23-24).

Implication: on Windows the `fs-ext` native module is loaded but **never invoked**; it is dead code at runtime (card line 146). The only runtime requirement is that `import { flock } from 'fs-ext'` resolves to a loadable module with a callable `flock` export. Therefore the native build is unnecessary on Windows, and a pure-JS stand-in for the `flock` export satisfies the loader.

## 4. Least-invasive fix plan (no Visual Studio, no upstream change)

Follow the repository's existing `patchedDependencies` precedent for native packages (`README.md` lines 7-10: `patches/node-pty@*.patch` already rewrites an install script and entry file and is registered in `pnpm-workspace.yaml`). The patch lives in this repository only; `fs-ext` on npm is untouched.

### Plan

1. **Create the patch** `patches/fs-ext@2.1.1.patch` (pinned exact version, matching the manifest pin) with two edits to the package as pnpm unpacks it:
   - `package.json` → `"scripts": { "install": "node scripts/install.js" }` where `scripts/install.js` runs `node-gyp configure build` **only when `process.platform !== 'win32'`** and exits 0 on Windows with a one-line notice. A small script file matches the `node-pty` precedent and is easier to review than an inline `node -e` condition.
   - Entry file (`fs-ext.js`) → keep the native binding behind a guarded load: `let binding; try { binding = require('build/Release/fs-ext.node') } catch (err) { if (process.platform !== 'win32') throw err }`. When the binding is absent on Windows, export a **pure-JS `flock` fallback** that calls back with no error after emitting a single warning (`console.warn` once, module-level flag). Keep every other export unchanged; on Linux/macOS the binding loads exactly as before.
   - Generate with `pnpm patch fs-ext@2.1.1 --edit-dir <tmp>`, edit, then `pnpm patch-commit <tmp>` so pnpm writes the patch file and its hash.
2. **Register** in `pnpm-workspace.yaml`: add `'fs-ext@2.1.1': patches/fs-ext@2.1.1.patch` under `patchedDependencies`, and ensure `allowBuilds` still admits `fs-ext` so the (now conditional) install script runs on POSIX CI (`v0.1.3-alpha.1.md` lines 151-152).
3. **Re-run `pnpm install`** on the Windows machine. The install script short-circuits on Windows; no compiler is needed; exit 0.
4. **Boot and verify** (card verification, lines 155-156):
   - `node -e "require('fs-ext')"` loads without throwing;
   - calling `flock` on Windows warns once and calls back instead of throwing;
   - `dsh web --no-open` boots and answers HTTP 200; create a session and confirm `dsh-session-persistence-jsonl` writes its log (the Windows semaphore lock path is used; no `session.lock` file is created).
5. **Nothing else changes**: `package.json`/lockfile keep `"fs-ext": "2.1.1"`; `src/lease.ts` and `src/win32.ts` are not edited (making the `fs-ext` import dynamic would be a larger, optional follow-up, not needed for this fix).

### Why this is the least invasive option

| Alternative | Rejected because |
|---|---|
| Install Visual Studio Build Tools | Owner refuses; unnecessary because Windows never calls `flock` (`lease-excerpt.md`) |
| `pnpm install --ignore-scripts` | Leaves `fs-ext` unloadable; service fails at boot (section 2) |
| Patch upstream `fs-ext` | Forbidden by the task and the card ("do not patch upstream") |
| Downgrade `fs-ext` or swap the dependency | Changes the lockfile/dependency cohort; not a "no upstream touch" fix and not supported by the card |
| Edit `lease.ts` to use a dynamic import | A source change to a host package; larger blast radius than the existing patch mechanism |

### Ownership, rollback, residual risk

- Files added/changed: `patches/fs-ext@2.1.1.patch` (new), `pnpm-workspace.yaml` (two keys), `pnpm-lock.yaml` (`patchedDependencies` hash). Rollback: remove the two entries and delete the patch file, then `pnpm install` (which fails again on this machine without MSVC, as before the fix).
- Residual risk: the patch is version-bound. A later dsh release that changes the `fs-ext` pin needs the patch re-based (or removed once the host stops depending on `fs-ext`; the 0.1.5-alpha.1 card list records `fs-ext` → `node-addon-system` packaging). POSIX behaviour is unchanged, but re-verify the Linux/macOS native build once after registering the patch.

## 5. Corridor card

**DSH-0.1.3-A1-03** — Windows install fails on the `fs-ext` native build; the runtime never calls `flock` on Windows. Type breaking; applies to any Windows machine without Visual Studio Build Tools upgrading to 0.1.3-alpha.1; touchpoints none (packaging/install surface); action level required-if-hit; source `dsh-v0.1.3-alpha.1` (`d347e70`), single-host field report Windows 11 without MSVC 2026-09-07. The fixture matches the card's symptoms, source facts (`fs-ext@2.1.1` pin, static `flock` import, `acquireLockHandleWin32` named semaphore) and recipe one-for-one.

## Skill files read

- `skills/plugin-upgrade/SKILL.md`
- `skills/plugin-upgrade/references/v0.1.3-alpha.1.md`
