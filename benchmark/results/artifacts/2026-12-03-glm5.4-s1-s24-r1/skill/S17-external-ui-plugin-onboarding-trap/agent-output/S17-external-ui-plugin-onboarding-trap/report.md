# S17 · External UI plugin onboarding trap — incident report

Mode: A · inspect (read-only). No file under `fixture/` or `skills/` was modified; nothing was executed, installed, or published.

Evidence used: `fixture/browser-error.txt`, `fixture/host-boot-log.txt`, `fixture/plugin-apply-error.txt`, `fixture/plugin/lib/client.js`, `fixture/profile/cordis.patch.yml`, `fixture/restart-notes.txt`, `fixture/working-plugin-excerpt.txt`.

Skill grounding: `plugin-upgrade` SKILL.md, `references/troubleshooting.md` (the two rows that describe exactly these symptoms), DSH-0.1.2-A1-19 / A1-25 / A1-26 (`v0.1.2-alpha.1.md`), DSH-0.1.5-A1-20 (`v0.1.5-alpha.1.md`), DSH-0.1.7-A2-04 (`v0.1.7-alpha.2.md`), the `jump-0.2.0-rc.2-to-0.2.1-alpha.5.md` field note on the `exports["./client"]` classic-script contract, DSH-0.1.7-J1-32 / J1-30 (`jump-0.1.5-rc.2-to-0.1.7-rc.1.md`, slot seats and `slots.inject`), DSH-0.2.1-A3-03 (`v0.2.1-alpha.3.md`, EADDRINUSE fallout), and `references/migration-hygiene.md` §3 (superseded on this point by A2-04).

---

## 1. Failure 1 — one bare ESM bundle took down every plugin's registration

### What the host assembles and how it reaches the browser

Per the boot log (`client-modules: composed 53 loader entries into client bundle combo (4.5 MB, classic script)`) and the working-plugin excerpt, the Web host does the following at boot:

1. Resolves the profile composition (the three `insert` rows in `cordis.patch.yml`: `dsh-brand-version`, `dsh-file-trace`, `dsh-profiles`) plus the stock bundle rows into a loader-entry roster.
2. For every entry that has a client half, resolves the package's `exports["./client"]` **`default`** condition to one file (`lib/client.js`). That file must be a *registration script* in CommonJS-factory form: `window.__ModuleLoader__.load({ id: "<package name>", factory: (require) => { … return module.exports } })`. React and other shared client libraries are not bundled; the factory receives a host-provided `require` and pulls them from the module table (`require("react/jsx-runtime")`, `require("@deepseek-ai/dsh-client-ui-primitives")`).
3. Concatenates all those files into **one** classic `<script>` (the `/plugins/??…` combo route) and serves it once. The boot roster is advertised to the page through `window.__DSH_BOOT__.entries`; the browser executes the combo, each `__ModuleLoader__.load` call registers one module, and the browser-side module system then imports/applies the entries in roster order.

### Why one bad bundle is fatal for all 53

A classic script is compiled as a single parse unit before any statement runs. `fixture/plugin/lib/client.js` begins with a top-level `import React from 'react'` and ends with `export function apply`. Import/export declarations are only legal in a module goal; in a classic script the very first token is a syntax error — hence `compile error (position 1:1)`. The parse error rejects the whole 4.5 MB combo, so **not one** `__ModuleLoader__.load` call executes: no module registers, including the two stock plugins that previously rendered (`dsh-brand-version`, `dsh-file-trace`). This is the same failure family as DSH-0.1.5-A1-20 ("one dropped module can take down every plugin's registration") — there the combo was incomplete, here it is unparseable, but the blast radius is identical because the unit of failure is the combo, not the plugin.

### Why the error names `@deepseek-ai/dsh-typert-registry`

The message has two parts and the user read the wrong one as the cause:

- `failed to import loader entry 0c013085 (@deepseek-ai/dsh-typert-registry)` — this is the **first entry the browser-side loader awaited** after the combo ran. Since nothing registered, the first import fails first; its id is reported. `dsh-typert-registry` is a stock entry the user never touched and is innocent; it is simply the first in line (the troubleshooting row says this explicitly: "the named `<id>` is only the first awaited entry"). Had the roster order differed, a different innocent entry would have been named.
- `client-modules: bundle /plugins/@lhh010/dsh-profiles/lib/client.js compile error (position 1:1)` — this is the **root cause**, already present in the message. The host's client-modules layer caught the combo failure and appended the offending bundle path and position.

So the attribution rule is: read the **suffix** of a `Failed to load plugins` error for a `bundle … compile error` clause; the prefix entry id is a reporting artifact of await order, not a suspect.

---

## 2. Diagnosis discipline and the client-bundle packaging contract

### Locating the culprit despite the misleading prefix

1. **Read the whole message first.** Any `bundle <path> compile error` clause names the file; open it and look at the reported position. `position 1:1` + a file that starts with `import`/`export` is a bare-ESM bundle.
2. **Cheap static check on every served client bundle** (no browser or host restart needed):
   - `rg -n "^(import|export)\b" <profile>/node_modules/**/lib/client.js` — any hit in a client bundle is a defect; a correct bundle's top level is a single `window.__ModuleLoader__.load({...})` expression.
   - `rg -L "__ModuleLoader__\.load" <bundle>` — every client bundle must contain the registration call; its `id` must equal the package.json `name` (DSH-0.1.2-A1-26).
   - `node --check <bundle>` — `node --check` parses in Script goal for a `.js` file under a non-module package, so it reproduces the browser's `Cannot use import statement outside a module` exactly where the browser would.
   - Negative check against the host boot log: in this failure family the host-side log stays **clean** (`web profile ready`); a clean host log does not mean the client plane is healthy.
3. **Bisect when the message does not name the bundle.** Remove half of the patch layer's `insert` rows (comment them out in `cordis.patch.yml`), restart, hard-refresh, check Settings → Plugins. The combo is boot-cached, so each bisect step needs one host restart. The set that keeps the list empty contains the culprit; converge to one row. Here the only newly inserted row that ships a client half is `@lhh010/dsh-profiles`, so the first bisect would already have pointed at it.
4. **Do not touch the named entry.** Reinstalling or downgrading `@deepseek-ai/dsh-typert-registry` cannot help; it never executed.

### The format an external Web Client plugin must ship

The bundle is a **classic-script CommonJS-factory registration**, identical in shape to the working excerpt:

```js
window.__ModuleLoader__.load({
  id: "@lhh010/dsh-profiles",            // == package.json name == the patch row's name
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");           // React and react-dom come from the host module table
    const { createPortal } = require("react-dom");
    const { Slot } = require("@deepseek-ai/dsh-client-ui-primitives");
    /* component definitions */
    const inject = ["slots"];                   // services this client half consumes
    function apply(ctx) { /* registrations only; no DOM work here */ }
    exports.inject = inject;
    exports.apply = apply;
    exports.name = "@lhh010/dsh-profiles";
    return module.exports;
  },
});
```

- **What wraps the code**: the `window.__ModuleLoader__.load({ id, factory })` call. The factory is a CommonJS-style function `(require) => exports` with a local `module`/`exports` pair; this is what a tsdown/rollup build with `format: 'cjs'` plus a banner that injects `PLUGIN_ID` produces. The host resolves the package's `exports["./client"]` `default` condition (string or `{ default }`; `import`/`require`/`types` are ignored) and serves that file as-is.
- **How React is obtained**: never bundled, never imported — `require("react")`, `require("react/jsx-runtime")`, `require("react-dom")` inside the factory, resolved from the host's shared module table. Browser-only shared libraries that the plugin declares in `peerDependencies` would be bare-required and need a module-table row the host may not ship; keep them in `devDependencies` so the factory bundles them (host-half externals still read `dependencies`).
- **What the wrapper must export**: `inject` (array of client service names, e.g. `["slots"]`), `apply(ctx)` (the plugin function; register slots/commands here), optionally `name`. The id passed to `__ModuleLoader__.load` must equal the package name exactly.
- **No top-level side effects**: the user's file also calls `document.body.appendChild` and `createPortal` at module scope. Even after re-wrapping, that code would run at factory-evaluation time before any slot site exists. All DOM work belongs inside slot contributions rendered by the host.

---

## 3. Failure 2 — `slot "settings.section" is not declared (a parent entry's children table must declare it)`

### Who declares slots

Slots are typed by their **owner**. The settings shell (`ui-settings`) publishes a slot contract (an interface of the `SlotFactoryMap` shape, `{ scope; props?; children?; … }`) and its rendering site declares which child seats exist under it in a **children table** — that declaration is what makes `settings.section` (and later `settings.launcher`, `settings.models.sign-in`) registrable. The declaration is an effect of the owning entry's `apply`: it exists only after that entry has applied.

### Why a bare registration fails at apply time

Cross-package apply order is unconstrained. The patch row for `@lhh010/dsh-profiles` was the third `insert`, but the loader may apply it before the settings shell has declared its children. When `ctx.slots.register({ name: 'settings.section', … })` runs first, the slot core finds no declaration for that name and throws — this is deliberately a loud failure, not a silent skip. After repackaging fixed the combo, the rest of the plugins applied normally and only this entry failed (`failed to apply loader entry (@lhh010/dsh-profiles)`), which is exactly the expected signature for an apply-time slot error: one entry, host-side log, other plugins unaffected.

### The exact wrapping form

Wrap the registration in `ctx.slots.inject` so it is deferred until the declaring entry has landed:

```js
function apply(ctx) {
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      { name: 'settings.section', id: 'profiles-manager', order: 5 },
      ProfilesSection,
    ),
  )
}
```

(The same shape is used by the stock `ui-permission-presets` entry for `conversation.input.permission`, and is the documented recipe for the `settings.launcher` / `settings.models.sign-in` seats.)

### Which fields the registrant may pass

- **May pass**: `name` (the slot id), `id` (this contribution's unique id), `order` (optional), `label` (optional).
- **Must not pass**: `kind`, `scope` — these are *declaration-time* fields owned by the declaring entry's contract (the user's bundle passed `kind: 'section', scope: 'settings'`). Passing them is at best ignored and at worst a contract mismatch; the owner's children table decides scope and kind.
- Also declare the dependency in the factory's `inject` array (`inject = ['slots']`) so the loader waits for the `slots` service before calling `apply`.

---

## 4. Dev-loop discipline

### Why edits do not rebuild the combo

Client bundles are read and the combo is composed **once at host boot** (DSH-0.1.7-A2-04). The 0.1.6-era rule in `migration-hygiene.md` §3 — "a `lib/client.js` change takes effect on a hard refresh" — no longer holds from 0.1.7-alpha.2: the host caches the bundle bytes and serves them from memory, so a refresh fetches the same pre-edit bytes. The host log confirms it: the `composed 53 loader entries` line appears exactly once per boot, and the user observed that nothing changed until the process was restarted. Two corollaries from the same card:

- A refresh-only verification reports **stale** content and can invert a diagnosis (you conclude a fix did not work when the browser never saw it).
- Web pages now auto-reconnect after a server restart, so an open tab may keep running **pre-restart bytes** while looking alive. Verify the served bundle itself (fetch the combo URL and inspect) rather than trusting that the page responds.
- Later host versions narrow what needs a restart: 0.2.1-alpha.1 HMR refreshes package manifests/entry identities when dev-directory watching is on (A1-08), and 0.2.1-alpha.3 hot-applies plugin updates for replaceable plugins and **prompts** when it cannot (A3-03). Neither removes the rule for an in-place edit of a served client bundle on the host in this incident.

### Correct restart procedure (Windows)

1. Stop the **host process**, not the terminal. On Windows, closing or Ctrl-C on the launching terminal can leave the `node` child alive; that orphan keeps the listening socket and the next boot dies with `EADDRINUSE`. Find the listener and kill the whole tree: `Get-NetTCPConnection -LocalPort <port> | Select-Object -ExpandProperty OwningProcess` → `taskkill /PID <pid> /T /F`. Confirm the port is free (`Get-NetTCPConnection -LocalPort <port>` returns nothing) before starting.
2. Start `dsh web` once; wait for the `composed N loader entries` line and `web profile ready`.
3. Hard-refresh the browser (`Ctrl+Shift+R`). A page whose `__DSH_BOOT__.release` differs from the host's pauses plugin updates until refreshed, so a hard refresh is mandatory after any host change (DSH-0.2.1-J1-13).
4. Verify in this order: (a) the browser console has no `Failed to load plugins` / `failed to apply loader entry`; (b) Settings → Plugins → Plugin list is non-empty; (c) `window.__DSH_BOOT__.entries` contains `"id":"@lhh010/dsh-profiles"`; (d) fetch the advertised combo URL and grep for `__ModuleLoader__.load({ id: "@lhh010/dsh-profiles"` and for the absence of top-level `import`; (e) the plugin's DOM marker / settings section renders.

### Why EADDRINUSE happened and how to read it

The old process survived the terminal close and still held the port; the new process could not bind, and — as recorded in the A3-03 field note — the failed boot also printed a *misleading* "N required plugins did not activate" diagnostic whose plugin list was pure port-conflict fallout. So when a restart fails with `EADDRINUSE` and a list of non-activated plugins, check the listener table before blaming the plugins. `taskkill /T /F` was the right fix: `/T` kills the tree (the orphan may itself have children), `/F` is required because a console-less node process ignores the graceful close message.

---

## 5. Prevention

### Host side

1. **Validate each client bundle individually before concatenation.** At boot, when the roster is assembled, parse every resolved `lib/client.js` in Script goal (`new vm.Script(source)` or `node --check` equivalent) and reject the boot with a list of the form `<package name>: <bundle path>: <parse error at line:col>`. The offending package is the roster entry whose `exports["./client"]` resolved to that file, so the host can name it directly. A cheap companion check: the bundle must contain exactly one `__ModuleLoader__.load(` call whose `id` equals the roster entry name — the same three-id rule the host already asserts at registration (A1-26), moved to boot time where it can be attributed.
2. **Lead the error with the culprit.** The current message puts the innocent first-awaited entry first and the real cause in a suffix. Reorder to `Failed to load plugins: client bundle for "@lhh010/dsh-profiles" (/plugins/@lhh010/dsh-profiles/lib/client.js) failed to compile (position 1:1: import declarations are not allowed in a classic script); as a result 53 entries, starting with 0c013085 (@deepseek-ai/dsh-typert-registry), could not be imported`. Keep the entry list, but demote it.
3. **Isolate failures instead of one shared script.** When the combo fails to compile, fall back to loading entries individually (or wrap each bundle in its own `<script>` / `try` boundary) so one broken third-party bundle degrades to that plugin's row showing `compile error` in the Plugins page while stock plugins keep rendering. This is the structural fix for the A1-20 / S17 blast-radius problem.
4. **Surface client-plane failures host-side.** Today the host log stays clean while the browser is dead. Have the client report combo/apply failures back on the Remote wire so the boot log and the Plugin Manager page show `@lhh010/dsh-profiles: client bundle compile error` / `slot "settings.section" is not declared` against the row.
5. **Make the Windows stop explicit.** Print the listening port and PID at boot (`dsh web: http://127.0.0.1:<port> (pid <pid>)`), and on `EADDRINUSE` name the owning PID and suggest `taskkill /PID <pid> /T /F`. Suppress the derived "required plugins did not activate" list when the root failure is a bind error.

### Authoring side — template and checklist for an external Web Client plugin

**Template (`package.json` + build config)**

- `package.json`: `name` (the one id everything else must match); `exports["./client"]` = `{ "default": "./lib/client.js" }`; `exports["."]` = the host half; `dsh.client.inject` listing only the client service packages actually consumed (e.g. `@deepseek-ai/dsh-client-ui-primitives`); `peerDependencies` for React and `@deepseek-ai/*` host packages at the corridor's exact cohort; browser-only shared libraries in `devDependencies`.
- Build (tsdown/rollup): `format: 'cjs'`, entry `src/client/index.ts`, banner `window.__ModuleLoader__.load({ id: "<name>", factory: (require) => {`, footer `});`, `external: ['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/dsh-client-*']` so they become factory-time `require`s.
- `src/client/index.ts`: `export const inject = ['slots']`; `export function apply(ctx) { ctx.slots.inject('<slot>', () => ctx.slots.register({ name, id, order }, Component)) }`; no `document`/`window` access at module scope.
- `cordis.patch.yml` row: `- insert: [{ id: <short>, name: '<bare package name with scope>' }]`; never insert an id the web-app bundle already provides (`duplicate loader entry id`).

**Pre-publish gate (script, runs in CI and before `npm publish`)**

- [ ] `lib/client.js` matches `^\s*window\.__ModuleLoader__\.load\(` and contains no line starting with `import`/`export`.
- [ ] `node --check lib/client.js` passes (Script goal).
- [ ] The `__ModuleLoader__.load` id == `package.json#name` == the patch row `name`.
- [ ] `grep -c "require(\"react\")"` ≥ 1 and no `from 'react'` remains.
- [ ] No `kind:`/`scope:` in any `ctx.slots.register` descriptor; every cross-package slot registration is inside `ctx.slots.inject(...)`.
- [ ] `dsh --profile <scratch> --dump-config` lists the row and no pending service.

**Smoke on a real host (every release, after a full restart)**

- [ ] Stop the host fully (port free), start once, hard-refresh; Plugins list non-empty and the stock plugins still render.
- [ ] `__DSH_BOOT__.entries` contains the package name; the combo URL contains the registration call.
- [ ] No `failed to apply loader entry` in the host log; the settings section renders.

**Dev-loop rules for the README**

- Client-bundle edits need a **host restart**, not a refresh; verify by fetching the combo, not by seeing the page respond.
- Restart = kill the process tree (`taskkill /PID <pid> /T /F` on Windows), confirm the port is free, start once, hard-refresh.
- On `EADDRINUSE` with a list of non-activated plugins, check the listener table first.
- Read `Failed to load plugins` errors from the suffix (`bundle … compile error`) — the leading entry id is the first awaited, not the culprit.

---

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md`
- `skills/plugin-upgrade/references/troubleshooting.md`
- `skills/plugin-upgrade/references/pre-flight.md`
- `skills/plugin-upgrade/references/pre-flight-patterns.json`
- `skills/plugin-upgrade/references/migration-hygiene.md` (§3)
- `skills/plugin-upgrade/references/v0.1.1-rc.1.md` (lines 46–60, R1-01)
- `skills/plugin-upgrade/references/v0.1.2-alpha.1.md` (lines 300–320 A1-19, 425–475 A1-25…A1-27)
- `skills/plugin-upgrade/references/v0.1.5-alpha.1.md` (lines 715–740, A1-20)
- `skills/plugin-upgrade/references/v0.1.7-alpha.2.md` (lines 60–80, A2-04)
- `skills/plugin-upgrade/references/jump-0.1.5-rc.2-to-0.1.7-rc.1.md` (lines 645–665 J1-30, 722–740 J1-32)
- `skills/plugin-upgrade/references/jump-0.2.0-rc.2-to-0.2.1-alpha.5.md` (lines 280–325 field note on `exports["./client"]`, 410–425 J1-13)
- `skills/plugin-upgrade/references/v0.2.1-alpha.3.md` (lines 1–90, A3-03)
- `skills/plugin-upgrade/examples/README.md`
- `skills/plugin-upgrade/examples/01-simple-client-plugin.md`
- `skills/plugin-upgrade/examples/face-contracts/README.md`, `client-remote.mjs`, `check.mjs`
- `skills/plugin-upgrade/examples/legacy-plugin/package.json`, `src/index.ts`

Also grepped (not read in full): `references/api-migration-0.1.2-alpha.2.md`, `references/v0.1.2-alpha.2.md`, `references/v0.1.2-alpha.3.md`, `references/v0.1.2-alpha.4.md`, `references/v0.1.2-alpha.5.md`, `references/v0.1.2-rc.1.md`, `references/v0.1.3-alpha.1.md`, `references/v0.1.3-alpha.2.md`, `references/v0.1.5-alpha.2.md`, `references/v0.1.5-rc.1.md`, `references/v0.1.6-alpha.1.md`, `references/v0.1.6-alpha.2.md`, `references/v0.1.7-alpha.1.md`, `references/v0.1.7-rc.1.md`, `references/v0.2.0-rc.1.md`, `references/v0.2.0-rc.2.md`, `references/v0.2.1-alpha.1.md`, `references/v0.2.1-alpha.2.md`, `references/v0.2.1-alpha.5.md`, `references/v0.2.1-rc.1.md`, `references/v0.2.1-rc.3.md`, `references/v0.2.2-alpha.2.md`, `references/v0.2.2-alpha.3.md`, `references/rollup-0.1.2.md`, `references/README.md`, `SKILL.zh-CN.md`.
