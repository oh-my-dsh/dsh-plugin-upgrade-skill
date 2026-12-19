# S17 · External UI plugin onboarding trap — incident report

Scope: static analysis of the evidence pack only (`browser-error.txt`, `host-boot-log.txt`,
`plugin-apply-error.txt`, `plugin/lib/client.js`, `profile/cordis.patch.yml`,
`restart-notes.txt`, `working-plugin-excerpt.txt`). Nothing in the fixture was executed or changed.
Line references below are to the fixture files.

## 0. Summary

| # | Symptom | Real cause | Fix |
|---|---------|-----------|-----|
| 1 | Browser: `failed to import loader entry 0c013085 (@deepseek-ai/dsh-typert-registry): client-modules: bundle /plugins/@lhh010/dsh-profiles/lib/client.js compile error (position 1:1)`; plugin list EMPTY | The new plugin shipped a bare ESM file as its client bundle. The host concatenates every entry's client bundle into ONE classic script; a top-level `import` is a `SyntaxError` at 1:1 in a classic script, so the whole combo failed to parse and nothing registered. The error names the first entry the loader *awaited*, not the entry that broke the script. | Ship the `window.__ModuleLoader__.load({ id, factory })` form; obtain React through `require('react')`. |
| 2 | Host: `failed to apply loader entry (@lhh010/dsh-profiles): slot "settings.section" is not declared (a parent entry's children table must declare it)` | The plugin *declared* a new slot named `settings.section` with `ctx.slots.register(...)`, while that name is owned by the Settings entry and is not declared by this entry. | Insert the component as a *child* of the already-declared slot with the child-insertion wrapper (`ctx.slots.extend(...)`) and let the owning entry declare the slot. |
| 3 | Every edit needs a host restart; one restart died with EADDRINUSE | The combo is assembled once at boot from the on-disk bundles and served from memory; nothing watches plugin files. On Windows, closing the terminal did not terminate the detached node process tree, so the port stayed bound. | Restart procedure: stop the host process tree (or use its own shutdown), verify the port is free, start again, hard-refresh. |

## 1. Failure 1 — one ESM bundle takes down every plugin

### 1.1 What the host assembles at boot

`host-boot-log.txt:3-5` shows the sequence: the patch layer resolves the 3 `insert` rows
(`dsh-brand-version`, `dsh-file-trace`, `dsh-profiles`), then `client-modules` *composes 53 loader
entries into client bundle combo (4.5 MB, classic script)*, and only then is the web profile ready.

Concretely, for each loader entry that declares a client asset the host:

1. resolves the entry's client file on disk (for an external plugin, `<plugin>/lib/client.js` — the
   path that appears verbatim in the browser error);
2. reads the file *as text* — no transpilation, no bundling, no module graph resolution;
3. concatenates all 53 texts in entry order into one script;
4. serves that single text with the classic (non-`type="module"`) script mechanism the browser
   loads once per page.

Each entry is expected to be a self-registering unit in the form shown in
`working-plugin-excerpt.txt:5-20`: a call to `window.__ModuleLoader__.load({ id, factory })`.
The loader receives `{ id, factory }`, stores the factory under `id`, and later *awaits* each entry
(calls the factory with a `require` that resolves shared modules such as `react/jsx-runtime` and
`@deepseek-ai/dsh-client-ui-primitives` from the host's module registry) to obtain the entry's
`exports` — `inject` and `apply(ctx)` — which the host then applies inside a Cordis plugin context.

### 1.2 Why the combo died

`plugin/lib/client.js:1-2` begins with `import React from 'react'` / `import { createPortal } from 'react-dom'`,
and `:23` has `export function apply`. Those are ESM-only tokens. When the composed text is
parsed as a classic script, `import` at the very first token is a `SyntaxError` reported at
*position 1:1* of that bundle's segment — exactly the message in `browser-error.txt:3`.

A parse error is not a runtime error: the browser rejects the *entire* script before executing a
single statement. Because all 53 entries live in one script, none of the `__ModuleLoader__.load(...)`
calls ran, so the loader's registry was empty: the plugin list was empty and the two stock header
plugins (`dsh-brand-version`, `dsh-file-trace`) vanished with it (`browser-error.txt:5-8`).
The 4.5 MB size is irrelevant; one bad byte is enough.

### 1.3 Why the error names `@deepseek-ai/dsh-typert-registry`

The browser-side loader does not know which entry broke the combo; it only knows that the entry it
is currently *importing* never resolved. The loader imports entries in a fixed order and the first
one it awaits is `0c013085` = `@deepseek-ai/dsh-typert-registry` (a stock package the user never
touched). That await rejects, the loader formats `failed to import loader entry <hash> (<name>)`,
and appends the last combo failure it was handed — the compile error of the *real* culprit:
`bundle /plugins/@lhh010/dsh-profiles/lib/client.js`. The headline names the victim of the
failure; the parenthetical names the cause. Read the parenthetical first.

## 2. Diagnosis discipline

### 2.1 Locating the culprit from the misleading error

1. **Read the whole message.** The trailing `client-modules: bundle <path> compile error` is the
   only part that identifies a bundle; the `loader entry ... (@deepseek-ai/dsh-typert-registry)`
   prefix is the first awaited entry.
2. **Confirm the "whole combo" hypothesis.** If *every* plugin is missing (not just the new one),
   the failure happened before any entry registered — a parse-time failure of the shared script,
   not an `apply`-time failure of one entry. An apply-time failure of one entry leaves the other
   entries alive (which is exactly what `plugin-apply-error.txt:5` shows on the second boot).
3. **Cheap static check per bundle.** Parse every installed entry's client file as a classic
   script, not as ESM: `node --check <file>` on a `.js` file with no nearest `"type": "module"`
   uses the CommonJS goal, so a top-level `import`/`export` is a `SyntaxError`; equivalently
   `new Function(fs.readFileSync(file, 'utf8'))` in a throwaway script, or the grep
   `^\s*(import|export)\b` over `*/lib/client.js`. The first file that fails is the culprit;
   the position reported (1:1) points straight at the first statement.
4. **Positive check.** The first non-comment statement of a valid bundle is
   `window.__ModuleLoader__.load({`. Anything else is not a loader entry.
5. **Bisect if the message had been less specific.** Remove `insert` rows from
   `profile/cordis.patch.yml` halves at a time (or move the suspect plugin directory out of
   `node_modules`), restart, hard-refresh, and watch the Settings → Plugins list: empty list = combo
   still broken. The last row whose removal restores the list is the culprit. Always bisect on the
   *rows*, never on the stock packages — a stock entry named in the error is innocent until a
   static check proves otherwise.

### 2.2 The client-bundle contract an external plugin must ship

- **Wrapper.** A classic-script statement, `window.__ModuleLoader__.load({ id, factory })`, where
  `id` is the package name exactly as the profile's `name:` row resolves it (the loader keys
  factories by this id) and `factory` is `(require) => { ...; return module.exports }`.
- **Module emulation inside the factory.** The factory creates `var module = { exports: {} }`,
  `var exports = module.exports`, marks it as an ES module with
  `Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })`, and returns
  `module.exports`. Bundlers produce this shape when targeting CommonJS/`library` output; the
  wrapper must not contain top-level `import`/`export`/`import.meta`.
- **React and other shared modules come from `require`.** The factory's `require` parameter is
  supplied by the host and resolves shared runtime packages — `react`, `react/jsx-runtime`,
  `react-dom`, `@deepseek-ai/dsh-client-ui-primitives`, ... — from the host's module registry
  (`working-plugin-excerpt.txt:11-12`). React must not be bundled into the plugin (duplicate
  React copies break hooks) and must not be imported from a CDN. Only the plugin's own code is
  in the file.
- **Exports.** `module.exports` must expose the Cordis plugin object: `name`, `inject` (e.g.
  `['slots']` so `apply` runs only after the slot service exists), `apply(ctx)`, and optionally
  `reusable`. `apply` must use the injected services and register everything through
`ctx.effect()` / `ctx.on()` / the service's own `register()` so that disposal removes the
  contribution.
- **No side effects at factory time.** `plugin/lib/client.js:18-21` appends a `div` to
  `document.body` and portals into it while the factory executes — before the host has mounted
  anything and outside any slot. Rendering belongs to the component the slot mounts; the DOM
  root belongs to the slot owner.
- **File naming/location.** The package manifest's client entry points at `lib/client.js`; the
  host does not compile `src/`, so `lib/client.js` is the *built* artifact and must be rebuilt
  with the plugin's own bundler every time the source changes.

## 3. Failure 2 — `slot "settings.section" is not declared`

### 3.1 What the message means

Slots are a two-party system. An entry that *owns* a region of the UI **declares** a slot in its
children table (`name`, `kind`, `scope`, which props a child receives). Other entries may only
**insert children** into a declared slot. At apply time the slot service resolves every
registration against the table of declared slots: `ctx.slots.register({ name: 'settings.section',
id: 'profiles-manager', kind: 'section', scope: 'settings', order: 5 }, ProfilesSection)`
(`plugin/lib/client.js:24-27`) is a *declaration-style* call with a `name` that this entry did not
declare, so the lookup fails before `apply` returns: `slot "settings.section" is not declared (a
parent entry's children table must declare it)`. The error is thrown inside this entry's `apply`,
so only this entry is rejected (`failed to apply loader entry (@lhh010/dsh-profiles)`) and all
other plugins render normally (`plugin-apply-error.txt:5`) — the signature of an apply-time error
as opposed to failure 1.

The ordering aspect: even with the right call, the declaring entry (the Settings page) must have
declared the slot before the child registers. The plugin does not control entry order; the
`inject: ['slots']` line guarantees the *service* exists, and the child-insertion wrapper below
queues the child if the owner has not declared the slot yet, whereas a raw `register` resolves
immediately against the current table.

### 3.2 The correct registration form

Insert the component as a child of the slot by its name, letting the slot service attach it to
the owner's declaration:

```js
const inject = ['slots']
function apply(ctx) {
  ctx.slots.extend('settings.section', { id: 'profiles-manager', order: 5 }, ProfilesSection)
}
module.exports = { name: '@lhh010/dsh-profiles', inject, apply }
```

Field rules for a registrant (child insertion):

| Field | Registrant | Note |
|-------|-----------|------|
| slot name (`'settings.section'`) | must pass | Targets an existing declaration; it is a *reference*, not a declaration. |
| `id` | should pass | Stable identity for the child; used for ordering, dedupe and disposal. |
| `order` | may pass | Placement among siblings. |
| `kind`, `scope` | must NOT pass | Owned by the declaring entry's table; passing them is what turned the call into a declaration. |
| `props` / `children` override of the owner's defaults | must NOT pass | A child receives the props the slot owner hands it. |
| Component | must pass | The React component to mount; it must not create its own DOM root. |

Use `ctx.slots.register({ name, kind, scope, ... }, Component)` only when the plugin *is* the owner
of a new region (e.g. it ships a new page and declares its own `profiles.panel` slot for others to
extend).

## 4. Dev-loop discipline

### 4.1 Why edits are invisible until restart

`host-boot-log.txt:4` and `restart-notes.txt:3-6` show the mechanism: at boot `client-modules`
reads every installed entry's client file **from disk once**, composes the combo in memory and
serves that text to every page load. There is no file watcher, no `fs.stat` re-check per request,
and no per-plugin URL; a hard refresh re-fetches the same in-memory combo. Editing `lib/client.js`
(or rebuilding the plugin) therefore changes nothing until the host process is restarted, at
which point the combo line appears again with the new content. (The plugin's *host* half —
`lib/index.js` — is likewise resolved once by the Cordis loader at boot.)

### 4.2 Correct restart procedure

1. Rebuild the plugin's own client bundle first (its bundler run), so the restart picks up the
   new artifact; confirm with the static check from §2.1 step 3.
2. Stop the **whole** host process tree, not the terminal window: use the launcher's own stop
   (Ctrl+C in the launching terminal and wait for exit, or the `dsh` stop path). Closing the
   terminal or the tab on Windows only kills the shell; children started by the host survive.
3. Verify the port is free before starting: `Get-NetTCPConnection -LocalPort <port> -State Listen`
   must return nothing. If a listener remains, find the owner (`Get-Process -Id <owning pid>`)
   and kill the tree: `taskkill /PID <pid> /T /F`.
4. Start the host, wait for `[boot] client-modules: composed ... loader entries` to appear once,
   then hard-refresh the browser (the combo is a classic script the browser may cache).
5. Check Settings → Plugins → list: an **empty** list means the combo failed again (§1); a
   populated list with one entry missing plus a host `failed to apply loader entry` line means
   an apply-time error (§3).

### 4.3 Why Windows died with EADDRINUSE

`restart-notes.txt:8-11` and `host-boot-log.txt:11-14`: the host is launched by a parent
(pnpm/tsx/node launcher) and spawns children (worker threads for the workflow provider,
subprocess/pty/terminal providers, the Node addon that owns the listener). On Windows these
children are not tied to the console's lifetime; closing the launching terminal sends no
`SIGTERM`-equivalent to the tree, the console simply goes away and the detached `node.exe` that
holds the listening socket keeps running. The next boot's `listen()` on the same port fails with
`EADDRINUSE` because a *live* process owns it (not a `TIME_WAIT` socket, which would clear on
its own). Killing only the visible parent would leave the listener alive; `/T` (tree) is required.

## 5. Prevention

### 5.1 Host side — name the real culprit

**At combo-assembly time (boot):** compile each entry's text individually before composing —
`new vm.Script(text, { filename: entry.clientPath })` (or `new Function`) per entry. A
parse failure logs `client-modules: entry @lhh010/dsh-profiles (/…/lib/client.js) is not a
classic-script loader bundle: <SyntaxError message>` and either fails the boot loudly or drops
*only that entry* with a visible marker, keeping the other 52 plugins alive. Cheap extra checks:
the text must start (after comments/whitespace) with `window.__ModuleLoader__.load(` and must not
match `/^\s*(import|export)\b/m`.

**At combo-failure time (browser):** when the shared script fails to parse, the loader should
report the combo failure itself (`client-modules: combo script failed to compile: …`) instead of
formatting it as `failed to import loader entry <first awaited>`; the loader knows it has zero
registered factories when the first await rejects, so it can say `0 of 53 loader entries
registered — the combo script did not execute`. Even better: serve each entry as its own script
tag (or wrap each entry in a try/catch `__ModuleLoader__.load` *inside* the loader so one
throwing factory cannot abort the others) so a single bad plugin can only fail itself.

**At apply time:** keep the current behavior (one entry rejected, others alive) but include the
declaring entry in the slot error: `slot "settings.section" is not declared by any loaded entry
(declared slots: …; did you mean ctx.slots.extend('settings.section', …)?)`.

### 5.2 Authoring side — external-plugin template and checklist

Template (`lib/client.js`, built by the plugin's bundler in CommonJS/`library` mode and then
wrapped by the loader shim):

```js
window.__ModuleLoader__.load({
  id: '@lhh010/dsh-profiles',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
    let React = require('react');
    /* … components … */
    const inject = ['slots'];
    function apply(ctx) {
      ctx.slots.extend('settings.section', { id: 'profiles-manager', order: 5 }, ProfilesSection)
    }
    module.exports = { name: '@lhh010/dsh-profiles', inject, apply };
    return module.exports;
  },
});
```

Checklist, in the order the three failures bit:

- [ ] **Packaging.** `lib/client.js` is a classic script: first statement is
      `window.__ModuleLoader__.load({ id, factory })`; no top-level `import`/`export`/`import.meta`;
      `node --check lib/client.js` passes; no React copy bundled (React via `require`).
- [ ] **Exports.** `module.exports` carries `name`, `inject` (lists every service used, e.g.
      `'slots'`), `apply(ctx)`; all contributions registered via `ctx.effect`/service `register`
      and disposed with the context.
- [ ] **No DOM at factory time.** No `document.*` outside a component's render/effect; no own
      portal root.
- [ ] **Slots.** Insert into existing slots with the child wrapper (`ctx.slots.extend('<declared>
      name>', { id, order }, Component)`), passing only `id`/`order`; use `register` only for
      slots this entry itself declares.
- [ ] **Profile wiring.** One `insert` row in the profile's `cordis.patch.yml` with a unique `id`
      equal to the loader `id`, the package resolvable from the web profile's `node_modules`, and
      the package manifest's client field pointing at `lib/client.js`.
- [ ] **Dev loop.** Rebuild the bundle → stop the host *tree* → confirm the port is free → start →
      one `client-modules: composed` line → hard refresh → Plugin list non-empty. On Windows use
      the launcher's stop, never close the terminal; if the port is held,
      `taskkill /PID <pid> /T /F`.
- [ ] **Reading errors.** Empty plugin list + `failed to import loader entry <stock name>` ⇒ read
      the `bundle … compile error` tail; one entry missing + `failed to apply loader entry` ⇒
      read that entry's `apply`.

## 6. Evidence index

- `browser-error.txt:3-8` — whole-combo failure named after the first awaited entry.
- `host-boot-log.txt:3-5` — patch rows → single combo composition (4.5 MB, classic script) → ready.
- `host-boot-log.txt:9-14`, `restart-notes.txt:3-11` — once-per-boot assembly; orphaned node
  process holding the port; `taskkill /T /F`.
- `plugin/lib/client.js:1-2,23` — bare ESM tokens (the 1:1 compile error); `:18-21` DOM at
  factory time; `:24-27` declaration-style slot registration.
- `plugin-apply-error.txt:3-5` — apply-time slot error isolated to one entry.
- `profile/cordis.patch.yml:7-9` — the `insert` row that installed the plugin.
- `working-plugin-excerpt.txt:5-20` — reference packaging: `__ModuleLoader__.load`, `require` for
  React and UI primitives, `inject`/`apply`, `return module.exports`.
