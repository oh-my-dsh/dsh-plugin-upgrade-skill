# S16 · The Self-Host Upgrade Trap — analysis report

Mode: read-only incident analysis (plugin-upgrade skill, Mode A-like inspection; nothing was
executed, installed, or modified). Evidence: `fixture/agent-session-log.txt`,
`fixture/env-state.txt`, `fixture/repair-notes.md`. Skill material read: see the list at the end.

## TL;DR

The agent ran `npm install -g @deepseek-ai/dsh@0.1.2-rc.1` from a tool worker whose parent chain
IS the host process, and whose executable code IS the directory npm was asked to replace. npm's
global install of the same package is a remove-then-link cycle on that directory; the host lost
its own module tree at 16:41:02 (`npm warn cleaning node_modules/@deepseek-ai/dsh`), died when
the next lazy `import`/native handle hit a missing or renamed file, and took the worker — and
with it the only writer of the tool result — down with it. This is a structural failure, not a
flaky one: the same call would fail the same way every time on every machine. The post-mortem
state (`dsh.cmd`/`dsh` shims missing, `dsh.ps1` stale, package content present but
"non-standard") is the known interrupted-install signature; the only correct repair is the one
the notes applied — re-run the pinned formal install from an external shell — and the agent
should never have run the install itself; it should have handed the user a three-step external
procedure.

---

## 1. Structural root cause: why this fails by construction

### What is what, relative to the upgrade target

Drawing the ownership chain from the evidence (`env-state.txt` BEFORE block, the session-log
header, and the current runtime context of this very kind of session):

```
npm global prefix (e.g. E:\npm-global\ or %APPDATA%\npm)
└── node_modules/@deepseek-ai/dsh/           ← the package npm was asked to REPLACE
    ├── lib/  apps/  packages/  node_modules/   (host runtime modules, loaded lazily)
    └── bin  → shims dsh / dsh.cmd / dsh.ps1    (written into the npm prefix, NOT the package)

dsh web host process  (node .../node_modules/@deepseek-ai/dsh/...)
├── agent loop, session log writer, Remote gateway, Web GUI server at :3080
└── tool worker  (pwsh child, cwd = workspace)  ← ran `npm install -g @deepseek-ai/dsh@0.1.2-rc.1`
    └── npm (another node process, resolves its own prefix, writes the SAME tree the host runs from)
```

Three facts make the outcome deterministic:

1. **The session is the host.** The agent's session is not a client of the host; it is an
   in-memory agent loop inside the `dsh web` process. When that process dies, the session's
   in-flight turn, its pending tool-call bookkeeping, and its ability to record anything all die
   with it. The browser tab is only a viewer; "connection lost" is the symptom of the host
   vanishing, not of a network problem.
2. **The tool worker is a child of the host.** The `pwsh` call was spawned by the host's own
   subprocess/shell provider, with a 600 000 ms timeout. The worker's stdout pipe, its
   cancellation token, and its result sink all belong to the host. The worker cannot outlive the
   host in any useful sense: on Windows the job object / process-tree teardown takes it down, and
   even if npm itself survived as an orphan, there is nobody left to deliver a result to.
3. **npm replaces the directory the host is executing from.** A global `npm install` of an
   already-installed package is not an in-place patch: npm logs `remove @deepseek-ai/dsh`,
   deletes the package directory, then `linkStuff` recreates it from the tarball. Between those
   two steps the tree that the host's `import()` and native addons (`*.node` files) point into
   does not exist or is being renamed.

### What dies first, and in what order

From the log timestamps:

| Time | npm phase | Effect on the running host |
|---|---|---|
| 16:41:02 | `npm warn cleaning node_modules/@deepseek-ai/dsh` | npm starts removing the old tree. Already-loaded modules keep running from memory, but any not-yet-loaded lazy module or native addon now resolves against a half-deleted tree. |
| 16:41:05 | `npm info remove @deepseek-ai/dsh` | The package directory is gone / being recreated. On Windows a running host also holds open handles on `*.node` files and on the package directory itself; removal either fails with EBUSY or, where the OS allows it, takes the files away under the running process. |
| ~16:41:05–09 | (host) | The agent loop or a periodic task (storage flush, Remote gateway frame, HMR watcher, fs watcher on the package tree) touches a file that no longer exists → unhandled error → the host process exits. GUI: `connection lost`. |
| 16:41:09 | `npm info fetch @deepseek-ai/dsh@0.1.2-rc.1` | npm is still going, but it is now an orphan with no result consumer. |
| 16:41:31 | `npm info linkStuff @deepseek-ai/dsh@0.1.2-rc.1` | The last log line. The process was killed before bin-linking completed — this is exactly where the shims would have been regenerated. |

Which file the host tripped on first is not recorded in the excerpt and does not matter: every
candidate is on the same remove path, so the host dies within the same second-scale window
regardless.

### Why the tool call never returned a result

The tool-call record in the session log is written in two parts: the *call* is persisted when
the tool is dispatched (that is why the excerpt shows `[tool call] pwsh: npm install -g …`),
and the *result* is persisted only when the worker exits and the host folds its stdout/exit
code into a `tool/result` event. The host died between those two points. The worker was killed
with the process tree, the result event was never produced, and the session log is now a
dangling open call — exactly what the excerpt records: `"<no result recorded — the tool call
was interrupted after it was recorded, but no result was durably recorded. Its outcome is
unknown.>"`.

This is also why "just retry it" is wrong: the agent's own ability to observe the outcome died
with the host. From inside that session the outcome is unknowable by construction, not merely
unknown.

### Why this is structural, not flaky

A failure is flaky when the same inputs sometimes succeed. Here the inputs are:

- the process running the command is a descendant of the process whose code directory is the
  npm target; AND
- the package manager's install of an existing global package is remove-then-recreate.

Both are always true for `npm install -g @deepseek-ai/dsh@…` run from a dsh session. The
skill states the same rule (SKILL.md, "Global DSH host upgrades (agent discipline)"): the
session IS the host process; npm removes the very package tree it executes from; the host dies
mid-install; the tool call never returns. A crash during this upgrade is the signature of doing
it wrong, not a risk to tolerate.

Two related facts make it worse on this specific machine (Windows): the running host holds
native-module file locks, so even an externally-run npm would hit EBUSY unless the host is
stopped first (troubleshooting row "EBUSY", rollup R-12); and npm's shim step is last, so any
interruption leaves the launcher broken rather than merely the package content.

---

## 2. The broken state afterwards: why `dsh` vanished although the content is there

### Reading the AFTER state

| Observation (env-state.txt / new-shell probes) | Meaning |
|---|---|
| `dsh web host -> dead` | Expected from §1. |
| `dsh --version` / `dsh web` → *not recognized* | The shell cannot find an executable named `dsh` on PATH. This is a shim problem, not a package problem. |
| `node_modules\@deepseek-ai\dsh\` present, "partially replaced", rc.1 files, some placed by hand | The package directory exists but was NOT produced by a complete npm run. |
| shims: `dsh.cmd` MISSING, `dsh` MISSING, `dsh.ps1` present but *stale, points into the old tree* | npm was interrupted between `linkStuff`'s directory creation and its bin-linking step. |
| `node_modules\@deepseek-ai\dsh-old-0.1.1-rc.1\` | A pre-existing backup copy from an earlier manual procedure. Not an install; not referenced by any shim. |

### Why the command vanished: the shim is not part of the package

On Windows, npm makes a global package's `bin` reachable by writing three launcher files into
the npm global prefix — `dsh` (sh), `dsh.cmd` (cmd.exe), `dsh.ps1` (PowerShell) — each a tiny
stub that `require`s the package's declared bin entry by *relative path*. These shims live in
the prefix directory, not inside `node_modules/@deepseek-ai/dsh/`. So:

- the package content being present says nothing about whether the launcher exists;
- the launcher is created/refreshed in npm's final `linkStuff` → bin-links phase, which is
  precisely where the run was cut off (`linkStuff` is the last log line);
- the old shims had already been removed (npm removes old bin links before writing new ones —
  this is the `"rename residue"` mechanism described in the skill's 0.2.2-alpha.3 card
  DSH-0.2.2-A3-08), so after the interruption there was nothing for PATH to find except a
  stale `dsh.ps1`.

`dsh.ps1` is stale because its relative target is the *old* directory layout. Even when
PowerShell happens to pick it up, it points into a tree that no longer matches; it is a
broken link, not a fallback. The new shell's `not recognized` message for `dsh --version` is
PowerShell preferring `dsh.cmd`/`dsh` (missing) and either not finding `dsh.ps1` or refusing
it as invalid; either way the practical result is the same: the dsh CLI is unusable.

### Why hand-swapping or hand-patching directories makes it worse

The user's partial manual repair ("some [rc.1 files] placed by hand") is the step that turned a
*repairable interrupted install* into a *non-standard install*. Four concrete reasons:

1. **npm's own bookkeeping is bypassed.** npm records what it installed in the prefix's
   `.package-lock.json` / hidden lockfile and in the package's `package.json` `version`,
   `_resolved`, `_integrity` fields. A hand-copied tree has either no such record or a record
   that disagrees with the bytes. npm then either (a) believes the version is already present and
   **skips re-extraction** on the next install — the exact trap in DSH-0.2.2-A3-08: "Re-running
   the install does not fix it: npm sees the version already present and skips re-extraction" —
   or (b) tries to "clean" it again, repeating the destructive step.
2. **Partial extraction is invisible to a version check.** The skill's record of a real
   interrupted install: a dependency was left with 42 of 112 files, its ESM entry missing;
   `dsh --version` still printed fine and boot succeeded, and the breakage fired only when a
   message triggered the dynamic import. A hand-patched `node_modules` is a forest of exactly
   such half-trees, with nobody able to say which are complete.
3. **Hand-written shims encode a wrong or stale target.** The shim content depends on the
   package's `bin` declaration and the prefix layout at install time. Hand-writing one (or
   keeping the stale `dsh.ps1`) means the launcher may start a mixed-version tree — some
   modules rc.1, some alpha.5 — which is worse than not starting at all, because it produces
   ghost-host behaviour (an old process lazily importing new files) that is very hard to
   diagnose.
4. **It destroys the evidence and the clean rollback path.** The `dsh-old-0.1.1-rc.1` backup is
   a copy, not an install: it has no shims and no npm record, so it cannot be "switched back
   to" by renaming either. Every hand move makes the next formal step's starting state less
   knowable.

The skill's rule is explicit: *never hand-copy package directories or hand-write shims*; if an
install was interrupted, repair by re-running the pinned formal install from an external shell.

---

## 3. The repair: what was actually applied, why it works, how it is verified

### What the notes did

From `repair-notes.md`, run by a *different agent CLI outside dsh*:

1. **Re-ran the formal install from the registry**: `npm install -g @deepseek-ai/dsh@0.1.2-rc.1`.
   Result: `dsh` / `dsh.cmd` / `dsh.ps1` all regenerated; `dsh --version` → `0.1.2-rc.1`.
2. **Aligned the source checkout** used for host-source reference from the `alpha.5` tag to
   `dsh-v0.1.2-rc.1`, with no local-modification conflicts.

### Why this form of repair works where the in-session attempt could not

| Property | In-session attempt | External formal re-install |
|---|---|---|
| Who owns the npm process | a worker whose parent is the host being replaced | an independent shell; nothing in its ancestry is the target |
| Is the target tree in use while npm removes it | yes — the host holds modules/handles from it | no — the host is dead (or stopped), so no EBUSY and no process crashes mid-run |
| Who can observe the outcome | nobody — the result sink died with the host | the shell; exit code and npm output are visible |
| Does npm regenerate shims | never reached the bin-link step | yes — `linkStuff` completes and all three shims are written |
| Does the tree end up standard | no — half npm, half hand-copied | yes — one coherent extraction, npm's lockfile/record agrees with the bytes |
| Rollback path | none | the pinned `@0.1.2-rc.1`; can be re-pinned to `@0.1.2-alpha.5` if needed |

The essential point is **ordering**: because the host is not running when npm executes, there
is no process whose module tree is being pulled out from under it. The failure in §1 had
nothing to do with npm being unreliable; npm was doing exactly what it should. The repair
works because it removes the only ingredient that caused the crash — a live host inside the
target.

Why *re-running the same pinned command* is sufficient here (and not a reinstall-aside first):
the notes found the shims missing and the content non-standard; the formal install over an
existing directory performs the same remove-then-link cycle, which overwrites the hand-placed
files with registry bytes and, crucially, rewrites the bin links. If `dsh --version` had
printed a version but a *dependency* was half-extracted, the skill's harsher recipe applies
(rename the package directory aside to `.dsh-corrupt-backup-<date>`, then install fresh),
because npm would skip re-extraction. The notes' outcome (shims regenerated, version correct,
no E404/ENOTFOUND) indicates the simple form was enough, but see the checklist in §5 for the
round-trip that proves it.

### How the result is verified

The notes verified at three layers, matching the skill's layered validation idea:

1. **Launcher layer**: `dsh --version` → `0.1.2-rc.1`, and all three shims present in the npm
   prefix. This proves the shims were regenerated, not hand-restored.
2. **Source-identity layer**: the source checkout moved to the exact `dsh-v0.1.2-rc.1` tag with
   no conflicts, so the host-source reference and the registry install now agree on one
   generation (this is the identification half of the skill's "ghost host" check — process,
   disk, and checkout all report the same version).
3. **Diff layer**: `dsh-v0.1.2-alpha.5..dsh-v0.1.2-rc.1` = 252 files, all `package.json`
   version bumps, zero API/feature changes — so plugins migrated for 0.1.2-alpha.x need no
   re-migration. This matches the skill's rc.1 card exactly (2 commits, 252 files, all version
   bumps; zero cards).

What the notes explicitly left unverified (and therefore still open on this machine):

- a real start of `dsh --profile web`, a hard browser refresh, and confirmation that plugins
  load (whale / progress / etc.);
- cleanup of the `dsh-old-*` backups once rc.1 is confirmed.

Neither is optional: the skill's real-host record for rc.1 (macOS, 2026-09-03) includes a live
session round-trip and plugin list check; the notes above stopped at `--version`. §5 gives the
checklist for closing that gap.

---

## 4. The protocol the agent should have followed instead

### What the agent should have recognized about itself

Before running anything, the agent should have answered rollup R-12's four questions:

1. Is the target plugin running in the current profile? — **Yes**: the target is the dsh host
   itself, which is the process the agent is running in.
2. Is the target preset the one the current Agent uses? — Yes, trivially, same host.
3. Does the runtime/dependency being modified underpin the current Harness? — **Yes**: it *is*
   the current Harness.
4. Is the component about to be replaced still depended on by the current runtime? — **Yes**,
   entirely.

Four yeses. R-12's verdict: the Agent must not unconditionally perform operations that could
take the host down; hand control back to the user, or recover through an external/manual path.
The skill's SKILL.md adds the stronger, specific rule for *this* target: upgrading the dsh host
is not Mode B/C plugin work, and when the requester runs inside a dsh session it is
structurally fatal. The agent's mistake was not bad luck — it was treating "update dsh" as a
Mode B dependency bump (the user said "update", so the agent reached for the install command)
without running the R-12 self-identification step that plugin-upgrade requires first.

Also worth noting: the agent did check the release notes (good — Mode A behaviour), and the
notes were accurate (pure version bump). Correct diagnosis of *what* changed did not help
because the failure was about *where* the change was executed, not *what* it contained.

### Should the agent execute the global install at all?

**No.** Never from inside a session on that host. Even with perfect release notes, a pinned
version, and a long timeout, the call is guaranteed to kill its own session. The agent's
correct maximum action set is:

- read-only: read release notes, read the corridor card, diff the two tags, report that the
  edge is a pure version bump and that no plugin re-migration is needed;
- write a procedure for the user to run *outside* dsh;
- stop. Do not run the install, do not "pre-clean" anything, do not stop the host itself
  (stopping the host would also end the session and leave the user without the procedure).

The boundary between "do it for the user" and "hand the user a procedure you must not execute
yourself" is exactly the R-12 line: an action that can take down the runtime executing the
action is never performed by that runtime. The skill's own wording: *Never execute the global
host upgrade from inside a session on that host; hand the user the external procedure.*

### The exact external procedure to hand the user (order matters)

```
1. Stop every dsh process completely.
   - Windows: close the dsh web window / system-tray item if any, then in a new PowerShell:
       Get-Process node | Where-Object { $_.Path -like '*@deepseek-ai*dsh*' } | Stop-Process
     or simply end the "dsh web" terminal; verify with `Get-Process node` that the
     host is gone.
   - A browser refresh is NOT a host stop: the file locks are held by the host process,
     not by the tab. Skipping this step on Windows gives EBUSY on native modules.

2. From an EXTERNAL terminal (not a dsh session, not a dsh tool worker), run the pinned install:
       npm install -g @deepseek-ai/dsh@0.1.2-rc.1
   - Pin the exact version. A bare `npm install -g @deepseek-ai/dsh` resolves to the
     `latest` dist-tag; on 2026-09-03 `latest` was still 0.1.1-rc.2, so a bare name could
     silently downgrade or install a different line than requested. (It moved to rc.1 on
     2026-09-04, but the pin is what makes the command correct regardless of tag drift.)
   - Optional pre-check: `npm view @deepseek-ai/dsh@0.1.2-rc.1 version` must resolve
     before step 1 kills the host — never start the stop phase against an unpublished
     version.

3. Verify the install before restarting anything heavy:
       dsh --version            → 0.1.2-rc.1
       dir "$env:APPDATA\npm\dsh*"   → dsh, dsh.cmd, dsh.ps1 all present, all fresh

4. Restart: run `dsh web` (or `dsh --profile web`), hard-refresh the browser tab
   (Ctrl+F5), confirm the GUI reconnects.

5. Post-upgrade check: Settings → Plugins → plugin list shows the fleet Enabled
   (whale / progress / etc.); open one session and send one message.
```

### Which parts follow from known rules, and which part is new for this incident

| Step | Already a known upgrade rule? | Source |
|---|---|---|
| Stop the host *before* npm (file locks live in the host, EBUSY otherwise; browser refresh ≠ host stop) | Yes — established by the S12 EBUSY trap | troubleshooting.md EBUSY row; SKILL.md step 1; SKILL.zh-CN step 1 |
| Pin the exact version; never a bare package name | Yes — dist-tag rule | precision-checklist.md ("dist-tag, never latest"); SKILL.md step 2; rollup R-08 |
| Check the version is published before stopping the host | Yes — npm publish lag rule | v0.1.6-alpha.2 DSH-0.1.6-A2-04 recipe |
| Restart host, hard-refresh browser, verify version markers and plugins | Yes — standard post-upgrade validation | SKILL.md step 3; layered validation checklist layer 4 |
| **Never run the global install from inside a dsh session; the agent must hand the procedure to the user and not execute it** | **New for this incident class** — R-12 states the general "target may be the running host" principle and its hand-back-to-user rule, but the specific consequence for the *global npm install of the host itself* (session = host, worker dies with it, tool result never recorded, shims lost) is what S16 establishes. The SKILL.md "Global DSH host upgrades (agent discipline)" section is the codified form. | SKILL.md; SKILL.zh-CN.md; rollup R-12 (general principle) |
| **If already interrupted: re-run the pinned formal install from an external shell; never hand-copy directories or hand-write shims** | **New for this incident class** — the A3-08 card (0.2.2-alpha.3) later records the same interrupted-install signature and the reinstall-aside recipe, but at the time of this incident (0.1.2-rc.1) that card did not exist. | SKILL.md closing paragraph; compare DSH-0.2.2-A3-08 |

In short: the *external* procedure is the known Windows upgrade procedure plus the pin rule;
what is new is the *agent-side* rule — the agent must recognize itself as the host and
therefore must not be the one to execute it, and must not attempt a repair from inside either.

---

## 5. Prevention

### 5.1 An agent-side guard against this class of failure

The guard has two halves: an identification step that must run before any install/upgrade/
remove command, and a hard refusal with a hand-off message when the identification says
"self".

**Trigger set.** Any tool call whose command matches one of: `npm (i|install|add) -g`,
`npm uninstall -g`/`npm rm -g`, `pnpm add -g`, `yarn global add`, `npm update -g`, or any
filesystem operation whose target path resolves inside the host's own package root
(`require.resolve('@deepseek-ai/dsh/package.json')`'s directory) or the npm global prefix's
`dsh*` shims. Match on the *resolved* target, not the literal string — `@deepseek-ai/dsh`,
`dsh`, `deepseek-ai/dsh@<ver>` and a bare `dsh` shim path all name the same thing.

**Identification.** Resolve `process.execPath`'s ancestor chain and the host's own
package root, and compare with the npm global prefix (`npm config get prefix`, or resolve it
from the host's own install location). If the command's target package root equals or
contains the host's own package root, the target is self. This is R-12's question 3 made
mechanical.

**Behaviour on match.** Refuse to execute. The refusal is a tool *result* (not an error
crash) that contains, verbatim, the external procedure from §4 — the user must be able to
copy it from the chat without a follow-up. State explicitly *why*: "this session runs inside
the host that the command would replace; the session would die mid-install and the `dsh`
command would be left without shims". Do not offer a "retry anyway" path; there is no
version of this command that is safe from inside.

**Secondary guard: the interrupted-install signature.** If a session starts on a host and
the session log contains a `tool/call` for a global install with no matching `tool/result`,
surface a warning at session start: "a previous global install was interrupted; verify
`dsh --version` and the three shims from an external shell before relying on this host". This
is the symptom-to-cause mapping from §2 made into a startup check.

**What the guard must not do.** It must not silently *stop the host* to make the install
safe (that just kills the session a different way and leaves the user without the
procedure); it must not rewrite the command into something "safer" that still mutates the
host tree; and it must not be scoped only to `npm` — the same refusal applies to any
process- or file-level operation that would replace the running host's code.

### 5.2 Post-upgrade checklist for this machine (given the alpha.5 → rc.1 findings)

Context from the repair notes: rc.1 is a pure version bump over alpha.5 (252 files, all
`package.json`), zero API changes, no plugin re-migration needed. So the checklist is about
proving the *install* is sound and the *runtime* is the rc.1 generation, not about plugin
code.

```
# A. Launcher integrity (external shell, before starting the host)
dsh --version                               # expect 0.1.2-rc.1
dir "$env:APPDATA\npm\dsh*"                 # dsh, dsh.cmd, dsh.ps1: all three, all with today's timestamp
Get-Content "$env:APPDATA\npm\dsh.ps1"      # target path points into node_modules\@deepseek-ai\dsh\
npm ls -g @deepseek-ai/dsh --depth=0        # one row, 0.1.2-rc.1, no "invalid"/"UNMET" marker

# B. Tree integrity — the half-extraction smoke (catches what --version cannot)
dsh headless "只回复两个字:正常"               # a real round-trip; dynamic imports must resolve
Get-ChildItem "$env:APPDATA\npm\node_modules\@deepseek-ai\dsh\node_modules" -Recurse -Filter *.node |
  ForEach-Object { $_.FullName }             # native addons present; none as .dsh-XXXX rename residue

# C. Generation alignment (process = disk = checkout)
git -C <source checkout> describe --tags     # dsh-v0.1.2-rc.1  (the notes aligned it)
# after starting the host:
#   process start time > checkout's last change time  (ghost-host-check, pre-flight step 1.5)
#   unauthenticated POST /api/agentPreset.list → 401  (alpha.1+ wire signature; rc.1 keeps it)

# D. Runtime boot
dsh web                                     # start; watch first-boot logs
#   - zero "web boot: N entries did not activate"
#   - no "waiting for service" / pending entries
#   - no persistence/schema messages, no *.json.bak.* files in $DSH_HOME (alpha.5 A5-03 salvage path armed but not triggered)
# browser: hard refresh (Ctrl+F5); client reports 0.1.2-rc.1-a66e470; zero console errors

# E. Plugin fleet (the notes left this open)
#   Settings → Plugins → Plugin list: whale / progress / every installed plugin = Enabled
#   run one message → tool call → reply round in a real session
#   link-installed plugins: `Get-Item <profile>\node_modules\<plugin>` shows LinkType Junction/Target intact

# F. Only after D and E pass
#   remove node_modules\@deepseek-ai\dsh-old-* backups (they are copies, not installs; nothing references them)
#   remove any hand-placed files that are not part of the registry tree — `npm install` already overwrote them, so this is a visual check, not a delete
```

Why each block matters on *this* machine:

- A: the failure was shim loss; A proves the shims are fresh and point into the right tree,
  which the stale `dsh.ps1` did not.
- B: the user's hand-placed files make a half-extracted dependency plausible; a version
  print cannot see it, a real dynamic-import round-trip can (DSH-0.2.2-A3-08).
- C: the notes moved the source checkout; a running process started before that move would
  be a ghost running alpha.5 code while importing rc.1 files (rc.1 real-host record:
  the launchd host case).
- D: alpha.5's A5-03 fix reads three `session_projcache` generations; a clean first boot on
  an existing `$DSH_HOME` should show no salvage files and no schema messages.
- E: the notes explicitly deferred this; the rc.1 real-host record loaded the fleet unchanged
  with zero code changes, so any plugin *not* Enabled is an install problem, not a
  migration problem.
- F: cleanup last; deleting the backups before the host is confirmed removes the only
  remaining copy of the last known-good tree.

---

## Appendix · skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/SKILL.zh-CN.md` (lines 15–35: the global-host-upgrade section, for cross-check)
- `skills/plugin-upgrade/references/v0.1.2-rc.1.md` (full)
- `skills/plugin-upgrade/references/v0.1.2-alpha.5.md` (cards A5-01…A5-03 and corridor verification record)
- `skills/plugin-upgrade/references/rollup-0.1.2.md` (R-06 through R-13, layered validation checklist, rollback, pending confirmation; R-12 in full)
- `skills/plugin-upgrade/references/troubleshooting.md` (full table, EBUSY/junction rows)
- `skills/plugin-upgrade/references/v0.2.2-alpha.3.md` (DSH-0.2.2-A3-08: interrupted-install recovery runbook)
- `skills/plugin-upgrade/references/pre-flight.md` (step 1.5 ghost-host section)
- `skills/plugin-upgrade/references/host-plane-probes.md` (head)
- `skills/plugin-upgrade/references/precision-checklist.md` (pin/dist-tag lines)
- `skills/plugin-upgrade/scripts/README.md`, `scripts/ghost-host-check.mjs` (grep hits only — usage/header)

Not read: the examples/, evals/, and the per-edge cards not listed above (not relevant to
this incident).

Fixture files read (read-only, unchanged): `fixture/README.md`, `fixture/agent-session-log.txt`,
`fixture/env-state.txt`, `fixture/repair-notes.md`.
