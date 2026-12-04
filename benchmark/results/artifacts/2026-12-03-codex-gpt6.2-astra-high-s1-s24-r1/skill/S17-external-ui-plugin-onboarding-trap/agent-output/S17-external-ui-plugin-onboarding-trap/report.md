# External web UI plugin onboarding incident

The first boot failed before any plugin could register. The second boot reached the apply hook of `@lhh010/dsh-profiles` and failed only there. The Windows bind failure happened earlier still, when a replacement host tried to open a port that the previous host still owned.

## First boot and fault isolation

The link in the web profile’s `node_modules` made the package resolvable, and all three `insert` rows resolved. At boot, the host read the enabled plugins’ client artifacts and concatenated their JavaScript into one 4.5 MB combo covering 53 loader entries. The browser received that combo as a classic `<script>`. It parses the entire script before executing the first statement. Line 1 of the shipped `lib/client.js` is `import React from 'react'`. That static module declaration is illegal in a classic script. The second import and the later ESM export also require module syntax. With the whole script rejected, even loader calls textually *before* the bad line never run.

The outer error names entry `0c013085` (`@deepseek-ai/dsh-typert-registry`) because its import was the first that the startup loader awaited. The nested compile error gives the actionable location, `/plugins/@lhh010/dsh-profiles/lib/client.js`, position 1:1. An empty Settings → Plugins → Plugin list and the loss of two previously working header plugins agree with a combo-wide failure. Evidence comes from `browser-error.txt`, `host-boot-log.txt`, `profile/cordis.patch.yml` and the delivered `plugin/lib/client.js`.

For a reproduction in a disposable copy of the profile, keep the stock roster fixed and bisect the patch layer’s enabled **insert rows**. Here the quickest split is the two previously working rows versus adding the new profiles row. Cold-start and hard-refresh for each trial, record whether the stock UI and plugin list return, then add back the isolated row to confirm the failure. Inspect the precise installed client file targeted by that row. A cheap scan such as `rg -n '^\s*(import\s|export\s)' lib/client.js` flags this fixture immediately. Checking only the author’s source would flag perfectly valid build inputs. For a reliable build gate, parse the **emitted** file with a JavaScript parser in classic-script mode, without executing it.

## Shipped client contract and second boot

Use the loader shell shown in `working-plugin-excerpt.txt`. The id matches the package’s advertised client entry. The browser host supplies the factory’s `require`, which resolves the shared React instance and, when JSX is compiled that way, `react/jsx-runtime`. Build source imports into that format. Return the plugin interface from the factory so the loader can read the dependency declaration and invoke the hook. A minimal shipped client illustrating both repairs is

```js
window.__ModuleLoader__.load({
  id: "@lhh010/dsh-profiles",
  factory: (require) => {
    const module = { exports: {} };
    const React = require("react");

    function ProfilesSection() {
      return React.createElement("h3", null, "DSH Profiles");
    }

    function apply(ctx) {
      ctx.slots.inject("settings.section", () =>
        ctx.slots.register(
          { name: "settings.section", id: "profiles-manager", order: 5 },
          ProfilesSection
        )
      );
    }

    module.exports = { inject: ["slots"], apply };
    return module.exports;
  }
});
```

On boot two, the other entries rendered, and `plugin-apply-error.txt` identifies the profiles entry’s own apply failure. The settings parent declares the slot in its `children` table. Acquiring the slots service with `inject: ["slots"]` gives the plugin the API, but the parent may apply later and its slot may still be undeclared. A bare `register` attempts immediate attachment. The name-specific `ctx.slots.inject("settings.section", callback)` waits for the owner’s declaration before running the registration. The contributor supplies `name`, its own `id`, `order` and optionally `label`, plus the component as the second argument. The parent owns structural fields `kind` and `scope`. Remove both from the contribution. Changing patch order would leave the dependency implicit.

## Development loop on this host

The single assembly line per boot and `restart-notes.txt` establish that this process keeps serving the boot-built combo. Editing a linked file changes the disk artifact only. Rebuild the plugin into its resolved client path, fully stop the old web host, confirm its listener is gone, then start the same web profile again. Wait for fresh combo assembly and readiness, hard-refresh, check the plugin list for the profiles and control entries, and open Settings to verify that the section renders. Checking a changed marker in the served combo distinguishes stale bytes from a new apply error.

On Windows closing the launching terminal left a Node descendant holding the listening socket. The next bind to that address failed with `EADDRINUSE`. Identify the listening PID (for example with `Get-NetTCPConnection -State Listen -LocalPort <port>`) and verify it belongs to the old host. If graceful shutdown leaves it alive, the recorded recovery is `taskkill /PID <old-host-pid> /T /F` against the identified old host tree. Verify the port has been released before relaunching.

## Prevention

- **Host startup.** While each input still has a package id and path, parse it as a classic script and report the first syntax error with package, resolved path, line and column before serving the combo. Check that its loader registration declares the expected id. Keep an offset-to-input table during concatenation so a final combo parse failure maps back to its source. Surface that diagnostic in the browser alongside the failed await.
- **Authoring template.** Provide the package’s client artifact mapping, matching loader id, shared React/JSX imports inside the factory, exported `inject` and `apply`, and the deferred foreign-slot example above. Test the packaged output in classic-script mode and capture its loader registration with a stub loader. Exercise apply with the settings parent arriving later and confirm exactly one section mounts.
- **Onboarding smoke check.** Document the profile link and insert row, a known-good control plugin, the full rebuild/stop/listener-check/start/hard-refresh sequence, and Windows process-tree recovery. Verify both registrations and the rendered settings contribution after a cold start.

## Scope and verification

Used the supplied `plugin-upgrade/SKILL.md` read-only inspection mode, its troubleshooting entries for combo failure and cross-entry slot injection, and its distinction between artifact delivery, registration and mount. The conclusions above use the supplied incident records and static artifact comparison. No live reproduction or version-migration baseline was collected. The bisection, example client and prevention checks are proposed procedures. Only this report was written.
