# S22 · The Duplicate Insert That Crashed the Boot — report

Mode: A · inspect (read-only diagnosis). Nothing under `fixture/` or `skills/` was modified; no install, migration, or boot was executed. All conclusions come from the four evidence files plus the plugin-upgrade skill's composition/loader references cited inline.

## 1. Root cause

**The two colliding declarations** (same loader entry id `workspace-files`, same package `@deepseek-ai/dsh-api-workspace-files`):

| # | Layer | File | Row |
|---|---|---|---|
| A | web-app **bundle** patch (npm tree, 0.1.5-alpha.2) | `node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-app/cordis.patch.yml` (L110-111 in the installed tree) | `- insert:` → `- id: workspace-files` / `name: '@deepseek-ai/dsh-api-workspace-files'` |
| B | **profile** user patch | `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml` (last block, hand-added) | `- insert:` → `- id: workspace-files` / `name: '@deepseek-ai/dsh-api-workspace-files'` |

Both are `insert` operations. Composition precedence (bundle patches → profile patch → `$DSH_HOME/cordis.patch.yml` → `--patch`) lets a *later* layer **override** an existing id, but an `insert` is not an override — it declares a *new* entry, and entry ids must be unique across the whole composed tree.

**Where the collision is detected** — in the Cordis **loader/composition layer**, before any plugin code runs. The stack in `boot-crash-log.txt` reads inside-out:

1. `EntryGroup.update` (`@deepseek-ai/cordis-plugin-loader/lib/index.js:91`) throws `TypeError: duplicate loader entry id: workspace-files` while applying the composed entry group: a second `insert` with an id already present in the group is rejected here.
2. `Include._apply` (`@deepseek-ai/dsh-app-boot/lib/index.js:240`) — `cordis:include` is the loader entry that applies a `cordis.patch.yml` file; its apply propagates the loader throw.
3. `boot` (`dsh-app-boot/lib/index.js:1534`) wraps it as `dsh: plugin tree failed to load: failed to apply loader entry include (cordis:include): …` and rethrows at `:1545`; `runProfile` → `runCli` exit with code 1.

So the failing stage is *plugin tree load* — the profile composition is being materialized into loader entries; no plugin module (`dsh-api-workspace-files` included) has been imported yet.

**Why the whole boot is refused instead of accepting the later row.** Three reasons, from the evidence and the loader semantics documented in the skill:

- *Id uniqueness is a loader invariant, not a merge policy.* Loader entries are addressed by id (`ctx.loader` lookups, `inject`/`require` by entry, later override rows that target `id:`). Two live entries with the same id would make every later address-by-id ambiguous, so the 0.1.5-line loader treats a duplicate `insert` as fatal. Per the loader card [DSH-0.1.6-A1 · loader/`EntryGroup.update`](../../skills/plugin-upgrade/references/v0.1.6-alpha.1.md), the pre-0.1.6 `EntryGroup.update()` was single-throw with **full rollback** of the whole group (`'loader entry rollback failed'`, `'duplicate loader entry id: …'`) — i.e. nothing partial stays mounted.
- *The maintainer's comment was wrong about the semantics.* `profile-patch-excerpt.txt` says “如果 web-app bundle 已包含此行则此条为冗余” — a duplicate insert is not redundant, it is a hard error; the only operation that is safely "redundant" on an existing id is an override row (`- id: workspace-files` **without** `insert`), and even that replaces the whole `config` rather than deep-merging it ([API-08](../../skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md) best practice 5).
- *DSH boots fail-loud.* `dsh-app-boot` turns any loader failure into a process exit rather than starting with a half-applied tree (AGENTS convention “misconfiguration fails loud”; the troubleshooting row for this exact symptom: `dsh-app-boot → cordis-plugin-loader → EntryGroup.update`). "Accept the later row" would silently hide a composition bug behind an arbitrary precedence rule.

**Why the sidebar read failed *before* the crash (the original symptom).** The maintainer's premise — "workspace-files is missing from the composition" — is false: row A proves the bundle already ships it on 0.1.5-alpha.2. The likelier cause is carded as [DSH-0.1.5-A1-20](../../skills/plugin-upgrade/references/v0.1.5-alpha.1.md): on an in-place npm-global upgrade the first post-upgrade boot serves a client combo that omits newly-added bundle modules (the `ui-sidebar-*` / `workspaceFiles` rows are new in the 0.1.5 line), so the new tab opens but its host/client halves never register — and **one host restart self-heals** the roster/combo mismatch. The correct next step at that point was a restart plus a 200/404 probe of a new module at the same rev, not a manual insert.

## 2. Layering rules for a profile patch acting on a bundle-provided plugin

| Operation on a bundle-shipped id (e.g. `workspace-files`) | Row form | Verdict |
|---|---|---|
| **Change its config / toggle it by id** | `- id: workspace-files` + `config: {…}` (and/or `disabled: true/false`) — **no `insert`** | **Safe** — this is the designed override op; later layers win. Caveat: `config` is a whole replacement, so restate every field you need. The plugin-manager and `tool-ralph` cards both use exactly this form (`disabled` override on a bundle row). |
| **`insert` an id no bundle ships** (the profile's own plugin) | `- insert:` → `- id: dsh-file-trace` / `name: '@dsh-external/dsh-file-trace'` | **Safe** — this is how the other rows in the same profile patch (`dsh-file-trace`, `dsh-profiles`, the six external client plugins) legitimately reach the composition, provided the package resolves from the profile's `node_modules`. |
| **`insert` an id a bundle already ships** | `- insert:` → `- id: workspace-files` | **Fatal** — `duplicate loader entry id` at `EntryGroup.update`; the whole boot aborts with rollback. Not last-wins, not merged, not a warning. |

**Which case is the maintainer's:** the third (fatal) one.

**The evidence row that proves it:** `web-app-patch-excerpt.txt` —

```yaml
- insert:
    - id: workspace-files
      name: '@deepseek-ai/dsh-api-workspace-files'
```

in the installed web-app bundle patch (L110-111), byte-for-byte the same `id`+`name` as the manual block at the end of `profile-patch-excerpt.txt`. The adjacent bundle rows (`session-controller`, `settings-controller`) are the control case: they are equally bundle-provided and were never hand-inserted, and they work.

## 3. Fix

**What to change:** in `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml` delete the entire hand-added block — the two comment lines and the three YAML lines:

```yaml
# workspace-files: 右侧 Sidebar 文件预览所需的宿主服务（0.1.5 系列新增）
# 如果 web-app bundle 已包含此行则此条为冗余；保留以确保升级 profile 不遗漏
- insert:
    - id: workspace-files
      name: '@deepseek-ai/dsh-api-workspace-files'
```

Leave every other row (`dsh-file-trace`, `dsh-profiles`, the six client plugins) untouched. Do **not** touch the bundle's `cordis.patch.yml` under `node_modules` — it is the correct owner of the row, and a hand edit there would be lost at the next upgrade anyway. Do **not** rename the manual id (e.g. `workspace-files-2`) to dodge the check: that boots but mounts the host service twice.

**Verification after the edit (read-only first):**

1. `dsh --profile web --dump-config | Select-String -Pattern 'workspace-files'` — exactly one row, `name: '@deepseek-ai/dsh-api-workspace-files'`, no stderr diagnostics ([API-08](../../skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md) verification).
2. Start `dsh web` once; hard-refresh the browser; open the right-sidebar document tab and read a file. If the read still fails with 文件资源服务不可用, restart the host once more (A1-20 self-heal), then compare an old vs. new client module fetch at the same rev — old 200 / new 404 pins the gap to the host artifact set, not to the composition.
3. Only if a restart does not heal it: roll back with a pinned `npm install -g @deepseek-ai/dsh@<previous verified version>` from an external shell and report upstream with the 200/404 evidence.

**Is the plugin's own code at fault?** No. `@deepseek-ai/dsh-api-workspace-files` is never imported in the failing boot; the crash is produced while the loader is still materializing entries from the two patch files. **Could any plugin-side change resolve the boot failure?** No — a code change in `dsh-api-workspace-files` (or in any other plugin) cannot influence `EntryGroup.update`, which fails on the composition *before* plugin evaluation. The only fixes are compositional: remove the profile insert (correct) or stop inserting the row in the bundle (wrong — it would break every profile that relies on the bundle). The skill's own validation layer 2 states the rule: “the target profile's composition points to the expected package identity, with no old source or **duplicate rows**”.

## 4. Prevention

**Maintainer-side, before adding any row by hand:**

1. **Check the composed result, not your own YAML.** Run `dsh --profile web --dump-config` and search for the id; if it is already present, the composition already has it — do not insert. This is the one command that would have prevented the incident.
2. **Grep the installed bundle patches for the id and the package name** — read-only, in the npm tree the boot actually loads from:

   ```powershell
   $root = (npm root -g) + '\@deepseek-ai\dsh\node_modules\@deepseek-ai'
   Get-ChildItem $root -Directory -Filter 'dsh-*' |
     ForEach-Object { Select-String -Path (Join-Path $_.FullName 'cordis.patch.yml') -Pattern 'workspace-files|dsh-api-workspace-files' -ErrorAction SilentlyContinue }
   ```

   A hit in `dsh-web-app` means the row is bundle-owned.
3. **Read the release card for the line you are jumping to.** The 0.1.5-alpha.1 card lists `workspaceFiles` / `readByteRange` / `/api/file` / sidebar file opening as new in the 0.1.5 line: new *host-side* capabilities arrive as bundle rows automatically; an upgraded profile never needs to hand-insert them. The troubleshooting table has a dedicated row for `duplicate loader entry id` stating exactly this.
4. **Pick the operation that matches the intent.** Want it configured differently → override by `id` (no `insert`). Want it off → `disabled: true` override. Want a plugin the bundles do not ship → `insert` with an id you own. Never `insert` a bundle id.
5. **Attribute before editing.** For a post-upgrade feature that is present in the UI but fails at runtime, restart the host once and probe artifacts (A1-20) before concluding that a row is missing.
6. **For real installations prefer the manager.** Shipping the plugin as a bundle and installing via the Plugins page / `plugin_manager` / `dsh plugin` keeps row toggles as `disabled` overrides in the profile patch and never duplicates ids ([DSH-0.1.6-A2 plugin-manager card](../../skills/plugin-upgrade/references/v0.1.6-alpha.2.md)).

**Host-side — what dsh could print at boot to make this actionable.** The current text names the id but not the two owners, so the maintainer cannot tell *which* file to edit. The loader already knows both the entry that existed and the one being inserted, and app-boot knows which layer/file each `Include` is applying. A fail-loud message with attribution would be:

```
dsh: plugin tree failed to load: duplicate loader entry id: workspace-files
  already provided by:  bundle  @deepseek-ai/dsh-web-app
                      …\npm\node_modules\@deepseek-ai\dsh\node_modules\@deepseek-ai\dsh-web-app\cordis.patch.yml:110
  re-inserted by:      profile web
                      C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml:22
  fix: delete the re-inserted block (keep the bundle row). To change its settings, replace it with an
       override row that has no `insert`:  - id: workspace-files\n  config: {…}
```

Concretely: (a) carry the **layer name + file path + line** of both rows into the `duplicate loader entry id` error instead of only the id; (b) name **whom to blame** in the maintainer's terms — "re-inserted by profile web" vs "provided by bundle …" — so the edit target is unambiguous; (c) state **what to delete** and the override alternative in one sentence; (d) add a **pre-boot composition audit** (the same check `--dump-config` performs) that reports duplicate ids across layers *before* `Include._apply` throws, so the failure surfaces as a list rather than a stack trace; (e) keep the fail-loud behaviour — do not downgrade to last-wins, because a silently-duplicated service is worse than a refused boot. Note for the host team: on the 0.1.6-alpha.1 line `EntryGroup.update()` moved to per-sibling `.catch` + rollback removal and `watchUserPatches` now audits inactive entries with an `activationDiagnostic` — the duplicate-id case should be carried into that audit with the same attribution, otherwise it becomes a logged error instead of an actionable one.

## Summary

| Question | Answer |
|---|---|
| Colliding declarations | bundle row `web-app/cordis.patch.yml` L110-111 ↔ hand row in `~/.dsh/profiles/web/cordis.patch.yml`, both `insert: id: workspace-files` |
| Detection layer | Cordis loader `EntryGroup.update` (`cordis-plugin-loader`) via `cordis:include` / `Include._apply` in `dsh-app-boot`, before any plugin import; whole tree rolled back because entry ids are a loader invariant and dsh boots fail-loud |
| Safe vs fatal | override-by-id (config/disabled, no `insert`) safe · `insert` of an unshipped id safe · `insert` of a bundle-shipped id **fatal** — maintainer's case, proven by the identical row in `web-app-patch-excerpt.txt` |
| Fix | delete the 5-line manual block from the profile's `cordis.patch.yml`; nothing else; plugin code not at fault and no plugin-side change can fix a composition error |
| Prevention | `--dump-config` + grep installed bundle patches before inserting; after in-place upgrades restart once before diagnosing; host should print layer/file/line for both rows, the owner to blame, the block to delete, and the override-row alternative |

## Skill files actually read

Under `skills/plugin-upgrade/`:

- `SKILL.md` — full (mode selection, file-ownership boundaries, validation layer 2 “no duplicate rows”).
- `references/troubleshooting.md` — full; the `duplicate loader entry id` symptom row and its source note (discussion #5999).
- `references/api-migration-0.1.2-alpha.2.md` — API-08 section (L535-569): composition precedence, whole-config replacement, `--dump-config` verification.
- `references/v0.1.5-alpha.1.md` — DSH-0.1.5-A1-20 and the six-plugin crossing record (L712-744): in-place-upgrade combo gap and restart self-heal.
- `references/v0.1.6-alpha.1.md` — the loader/HMR behaviour card (L138-143: pre-0.1.6 `EntryGroup.update` single-throw + rollback, `'duplicate loader entry id'`) and the `tool-ralph` override recipe (L520-528).
- `references/v0.1.6-alpha.2.md` — plugin-manager card (L60-68): `disabled` override written into the profile patch, no duplicate ids.
- `references/v0.2.0-rc.1.md` — duplicate-id composition card (L84-92).
- `references/jump-0.1.5-rc.2-to-0.1.7-rc.1.md` — L80-95 and L140-155 (include-file denial as a whole; duplicate ids refused when saving presets).
- Ripgrep hits only (not read in context): `references/v0.1.2-alpha.4.md`, `references/v0.1.3-alpha.2.md`, `references/v0.2.1-alpha.2.md`, `references/v0.2.2-alpha.3.md`, `references/README.md`, `SKILL.zh-CN.md`, `scripts/plan-migration.check.mjs`, `examples/legacy-plugin/README*.md`.

Not read: `SKILL.zh-CN.md` body, `scripts/*.mjs`, `evals/`, `examples/*.md` (other than the README hits above).
