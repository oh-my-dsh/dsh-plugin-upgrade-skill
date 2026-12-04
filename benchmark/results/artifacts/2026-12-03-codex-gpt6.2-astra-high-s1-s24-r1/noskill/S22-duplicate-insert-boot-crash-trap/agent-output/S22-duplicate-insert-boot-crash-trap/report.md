# S22 | Duplicate workspace-files entry on web boot

## Root cause

The installed 0.1.5-alpha.2 web-app bundle already inserts the loader entry `id: workspace-files`, with `name: '@deepseek-ai/dsh-api-workspace-files'`. The final insert block in the web profile declares the same ID and package a second time. The decisive bundle evidence is the row at lines 110–111 of `packages/bundle/web-app/cordis.patch.yml`, reproduced in `web-app-patch-excerpt.txt`. The second declaration is visible at the end of `profile-patch-excerpt.txt`. The profile comment calling the row redundant is misleading. Each insert creates an entry.

In `boot-crash-log.txt`, `EntryGroup.update` in `@deepseek-ai/cordis-plugin-loader/lib/index.js:91:28` throws `duplicate loader entry id: workspace-files` when `Include._apply` applies `cordis:include`. IDs must uniquely identify entries in the composed group so that references and updates resolve to one entry. An insert has no last-write-wins behavior, even when both package names match. The include fails and dsh aborts plugin-tree loading before the workspace-files implementation can handle the failure.

## Profile layering rules

| Profile operation | Result |
| --- | --- |
| Target a bundle-provided entry by ID and update its config | Changes the existing entry while preserving its identity. |
| Insert a new entry with an ID absent from the composed tree | Valid way to add a profile-specific plugin, provided the package and configuration are valid. |
| Insert a second entry with a bundle-provided ID | Fatal duplicate at composition. The manual workspace-files block is this case. |

## Repair

In `C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml`, delete only the final manual workspace-files insert block (the enclosing `- insert:`, its ID and name), along with its misleading comments. Keep the bundle row and unrelated profile inserts. Restart `dsh web` and check that the duplicate-ID error clears. Then retry the Sidebar document read. The earlier 文件资源服务不可用 message establishes a read failure, but gives no diagnosis of its cause. Removing the duplicate addresses the subsequent boot crash.

The workspace-files plugin code is not at fault for the duplicate. No plugin-side change can remove this loader error because the collision occurs while constructing the tree.

## Prevention

Before adding a profile insert, inspect the active, installed version's bundle `cordis.patch.yml` files and their includes for the intended entry ID. For this profile, search the web-app bundle for `id: workspace-files`. If it exists, use an ID-targeted configuration update when a config change is needed.

The host could retain both source locations during include composition and print a diagnostic naming the conflicting ID, the original bundle row, and the profile insert. For example:

> Duplicate loader entry “workspace-files”. The web-app bundle already declares it in packages/bundle/web-app/cordis.patch.yml (lines 110–111). Remove the additional workspace-files insert from C:\Users\lhh\.dsh\profiles\web\cordis.patch.yml. To customize the existing service, target its ID with a configuration update.
