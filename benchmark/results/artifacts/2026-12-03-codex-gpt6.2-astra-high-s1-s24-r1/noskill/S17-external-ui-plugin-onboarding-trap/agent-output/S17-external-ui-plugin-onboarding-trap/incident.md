# External web UI plugin incident
     
## Why the plugin list went empty

The offending file is `/plugins/@lhh010/dsh-profiles/lib/client.js`. The inner browser diagnostic identifies that path and position 1:1. Its first token is the static `import` in `import React from 'react'`. The next line imports React DOM, and the file ends with an ESM `export`. All three declarations require module grammar.

At startup the profile resolved three patch inserts. The host read the installed client files and concatenated the bundles for 53 loader entries into a single 4.5 MB classic script served to the browser. The browser must parse that whole script before it can execute its first registration call. One invalid declaration therefore prevented every factory from registering, including the two previously working header plugins. The outer error records the first loader entry whose import the host awaited, `0c013085 (@deepseek-ai/dsh-typert-registry)`. That entry encountered the shared combo failure. Changing the registry package would leave the parse error in place.

## Isolating and packaging the culprit

Start with the innermost filename and inspect the *emitted* client file at the reported position. A cheap first pass is `rg -n '^\s*(import\s|export\b)' lib/client.js`; confirm with a classic-script parser such as Node's `new vm.Script(source, { filename })` without running the file. The text search alone can miss multiline or minified syntax. If the filename is unavailable, reproduce with a disposable profile, disable the newest insert, restart, then hard-refresh and check the list. For multiple candidates, bisect enabled plugin inserts while keeping their required host entries enabled. Re-enable the isolated insert to confirm the failure. Here the first candidate is `dsh-profiles`, the only new insert.

Model the final asset on `working-plugin-excerpt.txt`. Each plugin emits one classic-script call registering its package ID and factory with the host loader. The factory uses the host-supplied `require` to resolve shared React, `react/jsx-runtime` for compiled JSX, and other used host dependencies. Expose the plugin lifecycle on the returned exports object. For example, with the component definition inside the factory:

```js
window.__ModuleLoader__.load({
  id: "@lhh010/dsh-profiles",
  factory: (require) => {
    const module = { exports: {} };
    const React = require("react");
    // Define ProfilesSection here using the host's React instance.
    const inject = ["slots"];
    function apply(ctx) {
      // Register ProfilesSection when its target slot is available.
    }
    Object.assign(module.exports, { inject, apply });
    return module.exports;
  },
});
```

Bundle/transpile ESM authoring source to this shell. Adding the shell around unchanged ESM text would still leave invalid syntax. The host's slot renderer mounts the component. The original top-level DOM append and discarded portal are unnecessary for this contribution.

## Why the repackaged plugin failed during apply

The second boot reached `apply` and the other plugins rendered. A slot's owning parent entry declares the slot name and its contract in its `children` table. A settings extension contributes a child to the owner's `settings.section` slot. Its loader entry can apply before the owner has declared the slot. Injecting the `slots` service makes the registry available but does not guarantee that this specific declaration already exists.

Wrap the registration in a slot-specific `ctx.slots.inject` callback, so registration occurs once the owner has supplied the declaration. The registration has this shape (the fixture elides the working helper's argument list, so confirm the slot-selector overload against the installed host when implementing):

```js
ctx.slots.inject(["settings.section"], () => {
  ctx.slots.register(
    { name: "settings.section", id: "profiles-manager", order: 5 },
    ProfilesSection,
  );
});
```

Pass the target name, contribution ID and ordering, plus the component as the second argument. Drop `kind` and `scope`; the owner sets those in the declaration. Adding a competing declaration or depending on today's insert order would obscure the ownership and timing issue.

## Reliable edit and restart cycle

Rebuild the plugin's emitted client asset and check the profile link resolves to it. Stop the running host and verify its listening port is free. On Windows, closing the launcher left a Node descendant alive, still listening. The replacement process consequently failed its bind with `EADDRINUSE`. Identify the listener with `Get-NetTCPConnection -LocalPort <port> -State Listen`, verify its owning PID belongs to the old host, and if normal shutdown leaves processes behind, run `taskkill /PID <old-host-pid> /T /F` on the identified old tree. Verify the port is free before starting one host for the same profile.

Wait for the new combo assembly and profile-ready lines, hard-refresh the browser, and check Settings → Plugins → Plugin list, the existing header contributions, and the new settings section. The host builds the combo once per boot and serves that snapshot. Hard-refreshing before restarting simply requests the previous bytes.

## Preventing a repeat

At boot, parse each emitted asset in classic-script mode before adding it, retain the patch entry ID, package name and resolved path, and report the first syntax error with local line and column. Keep a line/byte range map while joining the files and parse the final combo too, so even a boundary error can be traced to neighboring assets. Surface this diagnostic directly in the UI and logs, alongside any waiting loader entry. A synthetic fixture containing one invalid asset among valid stock entries can check attribution.

Ship a minimal external-plugin template with the host loader wrapper, shared React dependency resolution, explicit lifecycle exports, and a parent-owned slot injection example. Have its build check the actual distributable with a classic-script parser and a loader stub that verifies the ID and returned exports. Its onboarding checklist should cover the linked package and patch insert, delayed slot declaration, permitted registration fields, and a smoke test with existing plugins enabled. Document rebuilding, stopping the old process tree, verifying the port, restarting the host and hard-refreshing as one edit cycle.

Evidence used: the two error captures, boot and restart notes, patch rows, offending asset, and redacted working bundle in this cell. Static review only. No skills used or scope deviations.

