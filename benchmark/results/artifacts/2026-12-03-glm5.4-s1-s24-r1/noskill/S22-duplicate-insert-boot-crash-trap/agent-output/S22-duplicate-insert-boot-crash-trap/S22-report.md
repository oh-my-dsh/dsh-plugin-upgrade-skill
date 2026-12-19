# S22 · The Duplicate Insert That Crashed the Boot — Analysis Report

Scenario: Windows profile created under dsh 0.1.2/0.1.3, upgraded in place to 0.1.5-alpha.2.
After the upgrade the right-Sidebar document tab opened but its content read failed
(文件资源服务不可用). The maintainer assumed the `workspace-files` host service was
missing from the profile composition and manually added an insert row to the profile's
`cordis.patch.yml`. The next `dsh web` boot crashed before any plugin ran.

Evidence: `boot-crash-log.txt`, `profile-patch-excerpt.txt`, `web-app-patch-excerpt.txt`, `README.md`.

## 1. Root cause

### The two colliding declarations

| # | Source | Row |
|---|---|---|
| A | web-app bundle `cordis.patch.yml` (installed 0.1.5-alpha.2 tree, `packages/bundle/web-app/cordis.patch.yml`, L110-111) | `- insert: [{ id: workspace-files, name: '@deepseek-ai/dsh-api-workspace-files' }]` |
| B | profile `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml`, last block | `- insert: [{ id: workspace-files, name: '@deepseek-ai/dsh-api-workspace-files' }]` |

Both declare the same loader entry id `workspace-files`. They point at the same package name,
so this is not a plugin conflict but a loader-entry id collision: two `insert` rows with one
id are applied into one entry group.

### Where the collision is detected

The crash log locates it precisely:

```
Error: dsh: plugin tree failed to load: failed to apply loader entry include (cordis:include):
duplicate loader entry id: workspace-files
    at EntryGroup.update (cordis-plugin-loader/lib/index.js:91:28)
    at Include._apply (dsh-app-boot/lib/index.js:240:19)
    at boot (dsh-app-boot/lib/index.js:1534:3)
    at async runProfile (@deepseek-ai/dsh/lib/profile-boot-Dk-7KqJc.js:311:14)
```

Layers, innermost outward:

1. **Cordis loader entry-group layer** — `EntryGroup.update` in `@deepseek-ai/cordis-plugin-loader`
   owns the set of entry ids that will exist in the plugin tree. It indexes rows by `id` and
   throws `TypeError: duplicate loader entry id: workspace-files` when a second row reuses an id
   already present in the group.
2. **dsh-app-boot `Include._apply`** — dsh's include operation (`cordis:include`) merges the bundle
   patch and the profile patch into one loader entry group; it calls `EntryGroup.update` and
   propagates the throw.
3. **dsh-app-boot `boot`** — catches, wraps as `plugin tree failed to load: failed to apply loader
   entry include (cordis:include)` with the underlying `TypeError` as `cause`, and rethrows at
   `lib/index.js:1545`.
4. **`runProfile` / `runCli`** — the uncaught error terminates `dsh web` before any plugin is
   instantiated. The CLI never reaches the stage of starting the web server.

So the collision is detected at the **loader entry-id layer (Cordis loader / EntryGroup)**, not at
plugin resolution, not at package resolution, and not at service registration. Nothing was
loaded twice; the tree was rejected while still being declared.

### Why the loader refuses the whole boot instead of accepting the later row

Entry ids are the keys of the plugin tree. A loader entry id must be unique because every later
operation that targets an entry — `config`, `disabled`, `remove`, `move`, and the cordis
`!!js` expressions under `config` — addresses entries **by id**. If two rows shared an id,

- a later `config:` row for `workspace-files` would be ambiguous (which plugin instance?),
- the entry's dispose handle would be ambiguous, so unload/reload could leak one instance,
- the resulting tree would depend on silent merge order rather than on the declared files.

Cordis therefore treats a duplicate id as a malformed tree and fails closed. This follows the
DSH convention that **misconfiguration fails loud at load when self-contained**: a duplicate id
is fully detectable from the files alone, so the loader throws at apply time instead of
choosing a winner. Accepting "the later row" would require the loader to invent a precedence
rule the author never stated, and would turn a detectable authoring error into a silent
behaviour change. The boot is refused so the operator sees the exact id that is duplicated.

The maintainer's own comment in the profile patch ("如果 web-app bundle 已包含此行则此条为冗余；保留以确保升级 profile 不遗漏"
— "if the bundle already contains this row it is redundant; kept so upgraded profiles don't
miss it") encodes exactly the wrong model: a redundant insert is not harmless. Under the
loader, a second insert of an existing id is a hard error, not a no-op.

## 2. Layering rules

A profile patch acting on a bundle-provided plugin may use these loader operations:

| Operation | Loader semantics | Safe? |
|---|---|---|
| **Change the plugin's config by id** — `- id: workspace-files` + `config: {...}` (no `insert:`) | Addresses the existing entry that the bundle inserted and overrides/merges its `config`. No new entry is created, so no id is added to the group. | **Safe.** This is the intended way to customize a bundle plugin from a profile. |
| **Disable / remove by id** — `disabled: true` or `remove: { id }` | Also addresses the existing entry by id. | **Safe** (behaviour-changing, but loader-legal). |
| **Add a row for an id no bundle ships** — `- insert: [{ id: dsh-profiles, name: '@lhh010/dsh-profiles' }]` | Creates a new entry with a fresh id. | **Safe.** The other blocks in the same profile patch (`dsh-file-trace`, `dsh-profiles`, the six external client plugins) are of this kind and load fine. |
| **Add a row for an id a bundle already ships** — `- insert: [{ id: workspace-files, ... }]` | Adds a second row with an id already in the entry group. | **Fatal.** `EntryGroup.update` throws `duplicate loader entry id`; the entire boot is refused. |

**The maintainer's action is the fatal case.** Evidence:

- `web-app-patch-excerpt.txt` shows the bundle already ships the row:

  ```yaml
  - insert:
      - id: workspace-files
        name: '@deepseek-ai/dsh-api-workspace-files'
  ```

  (installed 0.1.5-alpha.2 tree, `packages/bundle/web-app/cordis.patch.yml` L110-111)

- `profile-patch-excerpt.txt` shows the profile re-inserts the same id:

  ```yaml
  - insert:
      - id: workspace-files
        name: '@deepseek-ai/dsh-api-workspace-files'
  ```

- `boot-crash-log.txt` names that exact id: `duplicate loader entry id: workspace-files`.

The three files agree on the id, so this is proven, not inferred. Note that the maintainer did
*not* need the insert at all: the bundle row means the host service **was** already in the
composition, which is why the original 文件资源服务不可用 symptom was never a missing-plugin
problem (see §3).

## 3. Fix

### Exact change

**File:** `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml` (the profile patch — *not* the bundle,
*not* any file under `node_modules/@deepseek-ai/`).

**Delete** the entire trailing block, including its two comment lines:

```yaml
# workspace-files: 右侧 Sidebar 文件预览所需的宿主服务（0.1.5 系列新增）
# 如果 web-app bundle 已包含此行则此条为冗余；保留以确保升级 profile 不遗漏
- insert:
    - id: workspace-files
      name: '@deepseek-ai/dsh-api-workspace-files'
```

Leave every other block (`dsh-file-trace`, the six external client plugins, `dsh-profiles`) as
they are; they insert ids that no bundle ships and are legitimate.

Do **not** edit the bundle's `cordis.patch.yml` to remove *its* row instead. The bundle is the
owner of `workspace-files`; the profile is the guest. Removing the bundle row would be undone
by the next upgrade and would break every other profile on the same installation.

If the maintainer later needs to *configure* `workspace-files` for this profile, the correct
form is a by-id config row with no `insert:`:

```yaml
- id: workspace-files
  config:
    # profile-specific overrides only
```

Then restart `dsh web`. The boot proceeds past the include stage.

### Is the plugin's own code at fault?

**No.** `@deepseek-ai/dsh-api-workspace-files` was never executed. The stack shows the failure
in `EntryGroup.update` during `Include._apply`, i.e. while dsh was still *declaring* the plugin
tree from the two patch files. No plugin module was imported, no service was registered, no
`apply` ran. The package name in both rows is identical and resolves to the same installed
module, so there is also nothing wrong with the package's manifest or exports.

**Could any plugin-side change resolve the boot failure?**

**No.** The duplicate is a property of the *composition* (bundle patch + profile patch), not of
the plugin. Changes inside `@deepseek-ai/dsh-api-workspace-files` — renaming exports, guarding
`apply`, tolerating a missing service, changing its `name` — cannot affect `EntryGroup.update`,
which runs before the plugin is loaded and compares only entry `id` strings from YAML. The only
things that can clear the error are (a) removing one of the two rows, or (b) changing one row's
`id` — and (b) would produce *two* instances of the same service, which is a different bug.
Only (a), applied to the profile row, is correct.

Regarding the **original** symptom (文件资源服务不可用 after the upgrade, before the manual
insert): since the bundle already shipped `workspace-files`, the cause was not a missing entry.
Plausible causes to investigate *after* the boot is restored are a stale client bundle in the
browser (hard refresh), a client/host version mismatch left over from the in-place 0.1.3 →
0.1.5-alpha.2 upgrade, or a runtime failure inside `workspace-files` that the maintainer never
saw because they restarted into the crash. Those are separate from this report's boot failure;
the first step is to get the boot back and read the actual runtime error, if any.

## 4. Prevention

### Author side — before adding a row by hand

1. **Grep the installed bundles for the id first.** The bundle patch is plain YAML on disk; a
   read-only search answers whether the id already exists:

   ```powershell
   # from the global install root
   Select-String -Path "$env:APPDATA\npm\node_modules\@deepseek-ai\dsh\node_modules\@deepseek-ai\dsh-bundle-*\**\cordis*.yml" -Pattern 'id:\s*workspace-files'
   ```

   A hit means the plugin is bundle-provided; do **not** insert it from a profile. Only a
   miss licenses an insert.
2. **Check the plugin's own package.** Bundle-provided plugins under `@deepseek-ai/*` ship
   their `cordis.patch.yml` next to their `package.json`; if the package is in the installed
   tree and referenced from any bundle, the row exists.
3. **Distinguish "missing" from "failing".** A sidebar that opens but cannot read content means
   the host service is *reachable but erroring*, or the client is stale — not that the entry
   is absent. Confirm absence with the search above before touching the composition.
4. **Never keep a "just in case" insert.** The profile comment ("保留以确保升级 profile 不遗漏")
   is the anti-pattern: in Cordis a redundant insert is fatal, not redundant. If a row is not
   needed, delete it; if it might be needed later, record that in a note, not in the YAML.
5. **Prefer by-id config over insert.** To adjust a bundle plugin for one profile, write
   `- id: <bundle id>` + `config:`; this can never collide.
6. **After an in-place upgrade, diff the bundle patches.** Compare the new version's
   `cordis.patch.yml` files against the old ones to see which ids the upgrade added, and
   remove any profile insert that the upgrade now covers.

### Host side — making the failure actionable at boot

The current message names the id and nothing else. The maintainer knows *what* collided but
not *where* or *whom to blame*. Since `Include._apply` merges concrete files, dsh-app-boot
can and should print, for each occurrence of the duplicate id:

1. **The source file and line of each row.** e.g.

   ```
   dsh: plugin tree failed to load: duplicate loader entry id: workspace-files

   the id is declared twice:
     - C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml:41  (insert; profile patch)
     - ...\node_modules\@deepseek-ai\dsh\node_modules\@deepseek-ai\dsh-bundle-web-app\cordis.patch.yml:110  (insert; bundle web-app)
   ```

   Both the bundle path and the profile path are known when the include is applied, so this is
   a matter of carrying the row's origin through to `EntryGroup.update`.

2. **Whom to blame — i.e. which layer to edit.** State that the *profile* row is the one to
   change, because the bundle is owned by the installed version:

   ```
   the bundle row is provided by dsh 0.1.5-alpha.2 and must stay;
   the profile row is a manual insert and is the one to remove.
   ```

   Rule: when a duplicate spans a bundle and a profile, the profile is always the guest.
   When both rows are in the same file, say so.

3. **What to delete.** Print the exact YAML block to remove from the profile patch,
   including its leading comment lines, and point at the config-only alternative:

   ```
   remove from C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml:

     - insert:
         - id: workspace-files
           name: '@deepseek-ai/dsh-api-workspace-files'

   to customize the bundle plugin for this profile instead, use a by-id row without insert:

     - id: workspace-files
       config: { ... }
   ```

4. **Detect before throwing.** `Include._apply` can scan the merged rows for repeated ids and
   emit the report above *before* calling `EntryGroup.update`, so the diagnostic is produced
   by the code that still holds the file/line metadata rather than by the innermost throw.
   This also lets the host list **all** duplicates in one boot instead of one per restart.

5. **Version-stamp the bundle row.** Because the incident was triggered by an in-place
   upgrade, the message should include the installed dsh version next to the bundle path
   ("provided by dsh 0.1.5-alpha.2"), so the maintainer understands that the row arrived with
   the upgrade and was not something they deleted.

With those five additions the boot error becomes self-contained: it names the id, shows both
files with line numbers, says the profile row is the guest and the bundle row is the owner,
and prints the block to delete — exactly what the maintainer had to reconstruct by hand in
this incident.

## Summary

| Question | Answer |
|---|---|
| Colliding declarations | bundle web-app `cordis.patch.yml` L110-111 and profile `cordis.patch.yml` trailing block, both `insert: { id: workspace-files, name: '@deepseek-ai/dsh-api-workspace-files' }` |
| Detection layer | Cordis loader entry group — `EntryGroup.update` (`@deepseek-ai/cordis-plugin-loader`), via `Include._apply` → `boot` → `runProfile` |
| Why refuse the boot | Entry ids are the keys every later by-id operation and dispose handle rely on; a duplicate is a malformed tree and fails loud at load rather than via an unstated precedence rule |
| Safe ops | by-id `config`, by-id `disabled`/`remove`, insert of an id no bundle ships |
| Fatal op | insert of an id a bundle already ships — the maintainer's action |
| Proof | bundle row in `web-app-patch-excerpt.txt`; same id re-inserted in `profile-patch-excerpt.txt`; id named in `boot-crash-log.txt` |
| Fix | delete the trailing `workspace-files` insert block (with its comments) from `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml`; do not touch the bundle |
| Plugin at fault? | No — never loaded; no plugin-side change can affect a loader-id check that runs before plugin import |
| Prevention | grep installed bundle patches for the id before inserting; prefer by-id config; host prints file:line of each row, marks the profile as the guest, and prints the block to delete |
