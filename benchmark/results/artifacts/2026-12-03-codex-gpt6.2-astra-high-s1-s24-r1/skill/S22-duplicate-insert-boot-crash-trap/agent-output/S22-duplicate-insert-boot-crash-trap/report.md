# S22 · Duplicate workspace-files entry at web boot

Remove the final manual `workspace-files` insert from `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml`. The installed 0.1.5-alpha.2 web-app bundle already supplies this host plugin. The edit reverses the change that introduced the boot crash.

## Evidence and failure layer

The bundle excerpt identifies lines 110–111 of the installed `packages/bundle/web-app/cordis.patch.yml` as an insert with `id: workspace-files` and `name: '@deepseek-ai/dsh-api-workspace-files'`. The final insert in `profile-patch-excerpt.txt` declares that same ID and package. Its comment calls the second declaration redundant insurance. The log shows the actual consequence: `TypeError: duplicate loader entry id: workspace-files`.

In `boot-crash-log.txt`, `cordis:include` is applying the composed entries through `Include._apply` when `@deepseek-ai/cordis-plugin-loader` throws in `EntryGroup.update` (`lib/index.js:91:28`). IDs uniquely address entries within the group. Each insert creates an entry, even when the two package names match. Accepting the later insert as an override would silently discard one declaration and make ID-targeted edits ambiguous. The include fails its uniqueness check, and app boot propagates the failure because it cannot load the plugin tree.

## Profile layering rules

| Intended profile change | Operation and outcome |
|---|---|
| Customize a bundle entry | Target its existing ID with a configuration patch. This updates the fields of the single entry. |
| Add a plugin with a fresh ID | Insert once after checking that ID is unused across the active bundles and profile in the target group. |
| Insert an ID already supplied by a bundle | Fatal duplicate. The profile's final insert and the installed web-app row at lines 110–111 are this case. |

## Exact repair and verification

Delete this entire block from the **profile** patch, together with its misleading introductory comment. Retain the bundle row and the other profile entries, including `dsh-file-trace` and `dsh-profiles`.

```yaml
- insert:
    - id: workspace-files
      name: '@deepseek-ai/dsh-api-workspace-files'
```

The workspace-files plugin's implementation has no role in the duplicate-ID check. Changing its source cannot repair the composition failure. After the profile edit, run `dsh web` and check that the include succeeds. Then repeat the original document read. The sidebar had opened and reported 文件资源服务不可用 before the manual insert. Its cause remains undetermined from these excerpts. If it persists, check the effective composition, provider activation and availability to the client, and the loaded client artifact before considering a further change.

## Prevention and host diagnostic

Before adding an entry, inspect the patch shipped with the *installed* web-app version and the other active bundle and profile patches. Search for the proposed loader ID under `insert`. The installed web-app row already establishes ownership here.

The host could retain each entry's patch path and line number through include expansion and report both sources on a collision. For this incident an actionable diagnostic would be:

> Duplicate loader entry ID `workspace-files` while applying `cordis:include`. The web-app bundle provides it at `packages/bundle/web-app/cordis.patch.yml:110–111`. The web profile inserts it again at the final `workspace-files` block in `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml`. Remove that profile insert. To customize the bundled entry, patch its config by ID.

## Inspection scope

Applied the supplied plugin-upgrade skill in Mode A, using its composition ownership and enablement checks and the duplicate-entry guidance in `references/troubleshooting.md`. The evidence pack supports a read-only diagnosis. The maintainer's repair and runtime checks above are proposed, not executed. The task boundary excluded repository inventory outside the fixture and a live profile run. No install, migration or fixture edit was performed.

