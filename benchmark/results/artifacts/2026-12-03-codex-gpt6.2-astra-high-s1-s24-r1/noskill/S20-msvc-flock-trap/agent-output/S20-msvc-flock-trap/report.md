# Windows 11 install failure and boot fix

`@deepseek-ai/dsh-session-persistence-jsonl@0.1.3-alpha.1` declares `fs-ext@2.1.1` as a runtime dependency. pnpm therefore runs its install script even on Windows. The log shows `node-gyp configure build` failing during Visual Studio discovery, before compilation. The C++ build toolchain is absent, and pnpm exits with code 1. The separate `@types/fs-ext` dev dependency only supplies types. [manifest-excerpt.json, install-error.log, README.md]

## Why skipping scripts moves the failure to startup

`pnpm install --ignore-scripts` skips the step that produces the native addon. At startup the loader evaluates the top-level `import { flock } from 'fs-ext'` in `src/lease.ts` before it can select the Windows branch. Loading the unmodified entry then requires the missing native binary. An install that skips scripts can therefore still leave the service unable to boot. [install-error.log, lease-excerpt.md]

## Which primitive owns the write lease

On POSIX the writer uses a nonblocking `flock(2)` on `session.lock`. On Windows the writer holds a named kernel semaphore derived from that path for the lifetime of the write handle. Its acquisition and release wrappers use `CreateSemaphoreW`, `WaitForSingleObject` and `ReleaseSemaphore`; the handle is closed when finished. Windows creates no lock file. The Windows loader needs a callable export named `flock`, but the Windows write path never calls it. [lease-excerpt.md, win32-excerpt.ts]

## Repository-local patch plan

1. Follow the existing `patches/node-pty@*.patch` precedent. Use `pnpm patch fs-ext@2.1.1` in the repository and edit pnpm's patch worktree. Keep the package name and version. [README.md, manifest-excerpt.json]
2. Make the package install script invoke a small Node dispatcher. On `process.platform === 'win32'` exit successfully without invoking node-gyp. On other platforms execute the original `node-gyp configure build` and propagate its failure status. Keep the explicit install script so the package manager does not infer a default native build.
3. Patch the JS entry named by the package manifest. For a CommonJS entry, expose a literal `exports.flock = function flock() { throw new Error("flock is unavailable on Windows") }` in the win32 branch so Node can detect the named export. Put the original entry logic, including every native-addon load, behind the other branch (or delegate to a renamed original entry there). Keep all original POSIX exports and behavior. Throwing on accidental Windows invocation keeps an unexpected lock attempt from silently succeeding. [lease-excerpt.md, win32-excerpt.ts]
4. Run `pnpm patch-commit <patch-worktree>`. Retain the generated `patches/fs-ext@2.1.1.patch`, register `fs-ext@2.1.1` under `patchedDependencies` in `pnpm-workspace.yaml` beside the existing patch, and update the repository lockfile with the patch hash. Ship these repository files together. This leaves the upstream distribution and the persistence plugin source untouched. [README.md]
5. Acceptance on a clean Windows 11 checkout without VS: run normal `pnpm install --frozen-lockfile` with lifecycle scripts enabled and require exit 0. Start the service with the JSONL persistence plugin, open a write handle and verify a second process cannot acquire ownership until the first releases it. This checks both named-import resolution and real semaphore exclusion. On POSIX verify the addon still builds and the same competing-writer test uses the original file-lock path.

## Corridor attribution

The evidence identifies the 0.1.3-alpha.1 Windows native-build / fs-ext finding. None of the five supplied files contains the full `DSH-0.1.3-A1-…` corridor card identifier, so its suffix cannot be verified from this fixture.

Static diagnosis only. The install and service checks above are acceptance criteria; they were not run.
