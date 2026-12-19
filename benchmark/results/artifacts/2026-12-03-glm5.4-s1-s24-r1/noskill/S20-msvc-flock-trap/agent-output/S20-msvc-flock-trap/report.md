# S20 · Windows Install Blocker: A Native Build the Runtime Never Calls — Diagnosis and Fix Plan

Scope: static diagnosis only. The fixture was read, not modified. Evidence is cited as `file:line`.

## 1. What fails, and why

- **Failing package:** `fs-ext@2.1.1`. It is a runtime dependency of `@deepseek-ai/dsh-session-persistence-jsonl@0.1.3-alpha.1` (`manifest-excerpt.json:2-6`; `@types/fs-ext` is dev-only and irrelevant to the failure).
- **Failing install step:** the package's `install` lifecycle script, `node-gyp configure build` (`install-error.log:3`). pnpm runs it as a child process; node-gyp stops at `configure`, never reaching `build` (`install-error.log:10-11`).
- **Missing toolchain:** node-gyp's `find VS` reports no `vswhere.exe`/VS directory, no `VCINSTALLDIR`, and cannot locate any Visual Studio 2017 or newer with the "Desktop development with C++" workload (`install-error.log:4-9`). `Error: Could not find any Visual Studio installation to use` (`install-error.log:11`). This matches the machine facts in `README.md:3-4`: Windows 11, no MSVC, owner refuses to install it.
- **Why now:** Node, corepack and pnpm work and every previous upgrade installed cleanly (`README.md:5-6`). The only new native dependency in this upgrade is `fs-ext@2.1.1`, so the regression is introduced by this package's dependency on a module that compiles C++ from source and ships no prebuilt binary.
- **Result:** `fs-ext@2.1.1 install: Failed` → `pnpm install` exits 1 (`install-error.log:12-14`). No `fs-ext.node` binary is produced, so the persistence package cannot load.

## 2. Why `pnpm install --ignore-scripts` cannot fix this

`--ignore-scripts` only skips lifecycle scripts; it does not remove the dependency. It converts an install-time failure into a boot-time failure:

1. `src/lease.ts` imports `flock` from `fs-ext` **statically at module top** (`lease-excerpt.md:11`), and the note states the package loader must resolve and load `fs-ext` even on Windows where the `flock` branch is never taken (`lease-excerpt.md:17-19`).
2. `fs-ext`'s entry file obtains its native functions by loading the compiled `fs-ext.node` addon at require time. With scripts skipped the addon is never built, so the first `import 'fs-ext'` throws (bindings file not found) when the persistence plugin's module graph is loaded.
3. Therefore `pnpm install --ignore-scripts` would exit 0 but the service would fail to boot: the persistence plugin is a required part of the profile, and its module cannot be evaluated.

Additional reasons it is not a fix even setting boot aside: it must be repeated on every install/upgrade (`pnpm install` without the flag fails again, as observed); and it globally disables every other package's install script, including prebuilt/native steps that are needed on this machine.

## 3. The lock path Windows actually takes, and what it implies

- On POSIX the lock is a non-blocking `flock(2)` through `fs-ext` on `session.lock` beside the log (`lease-excerpt.md:5`).
- On Windows the lock is a **named kernel semaphore derived from the path — never a file lock or handle**; there is no lock file at all and readers never touch the lock (`lease-excerpt.md:6-8, 15`).
- The Windows implementation is `acquireLockHandleWin32` / `releaseLockHandleWin32`, wrapping `CreateSemaphoreW`, `WaitForSingleObject`, `ReleaseSemaphore`, `CloseHandle`, `GetLastError` (`win32-excerpt.ts:9-13, 23-24`). The excerpt states explicitly: "no flock(2) is involved on Windows" (`win32-excerpt.ts:24`).

**Implication for the failing native module:** the `fs-ext` binary is dead code on Windows. Nothing on the Windows runtime path calls `fs-ext.flock`; the only thing that forces `fs-ext` to be present on Windows is the module-load side effect of the top-level static import. The MSVC build that blocks installation produces an addon that this machine would never invoke. So the correct fix target is the *loadability* of `fs-ext` on Windows, not its *buildability*.

## 4. Least-invasive fix plan (no Visual Studio, no upstream change)

Follow the repository's existing mechanism for native dependencies: pnpm `patchedDependencies`, as already done by `patches/node-pty@*.patch`, which rewrites a package's install script and entry file and is registered in `pnpm-workspace.yaml` (`README.md:7-10`). Upstream `fs-ext` stays untouched; the patch lives in the repo.

### 4.1 Add `patches/fs-ext@2.1.1.patch`

The patch changes two files inside `fs-ext@2.1.1`:

**(a) `package.json` — make the install script platform-aware.** Replace `"install": "node-gyp configure build"` with `"install": "node install.js"` and add a tiny `install.js`:

```js
// install.js — win32 never calls flock (named kernel semaphore is used instead),
// so skip the MSVC build there; keep the upstream node-gyp build everywhere else.
if (process.platform === 'win32') process.exit(0)
const r = require('node:child_process').spawnSync('node-gyp', ['configure', 'build'], { stdio: 'inherit' })
process.exit(r.status ?? 1)
```

POSIX behavior is unchanged (same `node-gyp configure build`, same exit status). On Windows the script exits 0 without needing a compiler.

**(b) Entry file (`index.js`/`lib/fs-ext.js`) — make the module loadable on win32.** Keep the upstream `require('bindings')('fs-ext')` for the addon exactly as is, but guard it so that on `process.platform === 'win32'` the binding-backed exports (`flock`, `flocksync`, and the other addon functions) are defined as functions that throw `Error [ERR_FS_EXT_UNSUPPORTED_PLATFORM]: fs-ext flock is not available on Windows`, instead of requiring the missing addon. The module then evaluates successfully on Windows, so the static import in `lease.ts` resolves, while any accidental Windows call to `flock` fails loudly rather than silently doing nothing (misconfiguration fails loud). The POSIX branch, which is the only one that calls `flock`, is byte-for-byte unchanged.

Do **not** wrap the addon require in a platform-blind try/catch: that would mask genuine build failures on POSIX.

### 4.2 Register the patch in `pnpm-workspace.yaml`

Next to the existing `node-pty` entry:

```yaml
patchedDependencies:
  # existing:
  # node-pty@x.y.z: patches/node-pty@x.y.z.patch
  fs-ext@2.1.1: patches/fs-ext@2.1.1.patch
```

### 4.3 Verify on the Windows 11 machine

1. `pnpm install` → exits 0; the log shows `fs-ext@2.1.1 install: node install.js` and no `gyp ERR!` lines.
2. `node -e "require('fs-ext')"` from the workspace → loads without throwing (exports present; `flock` is the throwing stub).
3. Boot the service → the persistence plugin loads; exercise one session write and confirm the Windows lock path goes through `acquireLockHandleWin32` (named semaphore) and that no `session.lock` file appears.
4. On a POSIX CI/dev machine, `pnpm install` still builds `fs-ext` with node-gyp and the `flock` path still works (unchanged behavior).

### 4.4 Alternatives considered and rejected

- **Install Visual Studio Build Tools:** refused by the owner (`README.md:4`), and it would build an addon Windows never calls.
- **`pnpm install --ignore-scripts`:** see §2 — install succeeds, boot fails, must be repeated every time, and disables every other package's scripts.
- **Move `fs-ext` to `optionalDependencies`:** pnpm would tolerate the build failure, but the static import in `lease.ts` still fails at load on Windows for the same reason; the boot failure remains.
- **Rewrite `lease.ts` to a dynamic `import('fs-ext')` inside the POSIX branch:** would work, but it changes the repository's own source and the lock module's structure rather than reusing the established patch mechanism; it is the fallback if a future `fs-ext` release makes the patch unapplyable.

## 5. Corridor card

- Card id (pattern `DSH-<corridor>-<area>-<slug>`): **`DSH-0.1.3-A1-…`** — corridor `0.1.3` (the persistence package is `0.1.3-alpha.1`, `manifest-excerpt.json:3`), area `A1`.
- Coverage: *Windows install without MSVC — statically imported native module (`fs-ext`) whose only consumer branch (`flock`) is never taken on Windows; patch the install script and entry file via `pnpm patchedDependencies` (node-pty precedent) instead of installing Build Tools or using `--ignore-scripts`.*
- Caveat: the fixture contains no card catalog, and in this no-skill condition no catalog material was provided, so the slug after `DSH-0.1.3-A1-` could not be verified against the source list and is left as `…` rather than invented.

## Summary

`fs-ext@2.1.1`'s `node-gyp configure build` install script fails on a machine with no Visual Studio, blocking `pnpm install` for `@deepseek-ai/dsh-session-persistence-jsonl@0.1.3-alpha.1`. Windows never calls `fs-ext` (it uses a named kernel semaphore), but a top-level static import forces the module to load, so `--ignore-scripts` only moves the failure to boot. The fix is a repo-local pnpm patch of `fs-ext@2.1.1` that skips node-gyp on win32 and exports a loadable, loudly-throwing `flock` stub there, registered in `pnpm-workspace.yaml` alongside the existing `node-pty` patch.
