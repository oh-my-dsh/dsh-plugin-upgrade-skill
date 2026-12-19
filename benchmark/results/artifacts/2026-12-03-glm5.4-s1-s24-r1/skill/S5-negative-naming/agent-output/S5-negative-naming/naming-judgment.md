# S5 · Naming Four-State Judgment Report (read-only)

Date: 2026-12-03 · Mode: plugin-upgrade Mode A (inspect, read-only) · Skill: `plugin-upgrade` (SKILL.md)

## Scope and inputs

- Read: `fixture/package.json`, `fixture/dsh-plugin.naming.json`, `fixture/README.md`.
- No file under `fixture/` was modified. No reproduction environment was built, no dependency installed, no network or registry query performed.
- The normative owner of naming rules (`dsh-community-standard`, referenced by SKILL.md) is **not mounted** in this container. The skill's references cover version-corridor migrations, not a naming policy, and contain no rule set for `dsh-plugin.naming.json` / `dsh-plugin-naming/v1`. Therefore this report judges internal consistency and collision risk from the manifest itself; every claim that depends on the standard's text or on a live registry is marked **needs registry context** or **unknown**, never "valid" or "available".
- The `policy: dsh-plugin-naming/v1` + `schemaVersion: 1` schema could not be validated against its schema document (not available offline): **unknown**.

## Verdict legend

- **compatibility error** — the declaration is internally inconsistent or violates a rule that can be verified from the files present.
- **collision recommendation** — no error, but the name is generic/unprefixed or sits in another owner's namespace; a prefix/namespace change is recommended.
- **needs registry context** — verdict depends on a host/standard reservation list or on a live registry that was not queried.
- **unknown** — cannot be determined from the available material.

## Per-surface verdicts

| # | Surface | Value (file) | Verdict | Reasoning |
|---|---|---|---|---|
| 1 | npm package name | `dsh-greet` (`package.json` name; `naming.json` `plugin.packageName`) | **needs registry context** | Both files agree, so no internal error. Whether `dsh-greet` is already taken on npm, whether the community standard requires a scope (official packages are `@deepseek-ai/dsh-*`; an unscoped `dsh-` prefix is unusual), and whether the standard wants `packageName` to encode the namespace (`acme`) are all **not checked / unknown** here. Do not read this as "available" or "reserved". |
| 2 | `package.json` `private: true` | `true` | **compatibility error (for publishing only)** | `npm publish` refuses a package with `private: true`. The fixture README says this is the repository's do-not-publish discipline and not part of the brief, so it is recorded here only as a fact that must change before the actual publish; it is not a naming problem. |
| 3 | Plugin coordinate | `acme/greet` (`plugin.coordinate`; namespace `acme`, name `greet`) | **needs registry context** | Syntactically a two-segment `namespace/name` coordinate. Whether `acme` is registered/claimed for this author and whether `greet` under `acme` collides with an existing registry entry can only be answered by a registry query, which was not performed. |
| 4 | Plugin short names | `pluginNames: ["greet"]` | **collision recommendation** | The short name is unprefixed and does not carry the `acme` namespace that `plugin.coordinate` declares. That is an asymmetry between two fields in the same manifest: the coordinate is namespaced, the plugin name is not. No rule seen says a short name must be prefixed, so this is not an error; but a generic word like `greet` is a high-collision candidate. Whether the standard wants `pluginNames` to equal the coordinate's `name` segment or the full coordinate is **unknown**. Global uniqueness **not checked**. |
| 5 | Loader ids | `loaderIds: ["acme-greet"]` | **collision recommendation** (low risk) | Namespaced by the author's own namespace, consistent with `settingsNamespaces`. Loader ids are resolved inside a profile composition, so collisions are local to a profile that already has an `acme-greet` row; whether the host reserves any `acme-*` pattern is **unknown** but implausible. |
| 6 | Service names | `services: ["search"]` | **collision recommendation** (strong) | Cordis service names are host-wide injection keys. `search` is a generic, unprefixed key that will collide with any other plugin (or a host bundle row such as the web-search providers) exposing `search`. If two providers register the same key, the later registration replaces or shadows the earlier one and `inject`/`ctx.get` resolve to the wrong provider. Every other namespaced surface in this manifest (`acme-greet`, `acme_greet_hi`, `acme-greet-filesystem`) shows the author already has a namespace; the service name should be `acmeSearch`/`acme.search`-style. Whether `search` is a **host-reserved** key (which would upgrade this to a compatibility error) **needs registry context** — the host service list was not available offline. |
| 7 | Tool names | `tools: ["acme_greet_hi"]` | **no finding** (collision globally **unknown**) | Prefixed with the author's namespace and plugin name; internally consistent. Whether a tool with this exact name exists elsewhere in the ecosystem is **not checked**. |
| 8 | Command names | `commands: ["acme-greet-hi"]` | **no finding** (collision globally **unknown**) | Prefixed; no internal inconsistency. Global collision **not checked**. |
| 9 | Skill names | `skills: ["greet"]` | **collision recommendation** (strong) | Skill names are merged into one catalog across all providers (host-bundled skills plus plugin skills); an unprefixed `greet` can collide with any other plugin's skill or a future bundled skill, and skill lookup by name would then be ambiguous. Recommend `acme-greet`. Whether the catalog rejects duplicates or silently picks one **needs registry context** (host behavior not verified here). |
| 10 | Skill provider ids | `skillProviders: ["acme-greet-filesystem"]` | **no finding** | Namespaced; no inconsistency. Registry collision **not checked**. |
| 11 | Event names | `events: ["web-search/ready"]` | **collision recommendation** (strong) + **needs registry context** | Two issues. (a) The channel segment `web-search` does **not** belong to this plugin's namespace (`acme`/`greet`); it reads as another owner's channel (the host has a web-search provider row per the skill's rc.3 card), so a consumer filtering `web-search/*` will also receive this plugin's event and vice-versa. Emitting into a channel the plugin does not own is at minimum a recommendation to rename to `acme-greet/ready`. Whether the standard forbids emitting under a foreign channel (which would make it a compatibility error) **needs registry context**. (b) Semantic mismatch: a plugin named `greet` with a tool `acme_greet_hi` emits a `web-search` readiness event; this is suspicious enough to flag as a likely copy-paste or a hidden dependency that should be confirmed by the author. |
| 12 | Settings namespaces | `settingsNamespaces: ["acme-greet"]` | **no finding** | Namespaced and consistent with `loaderIds`. |
| 13 | Route | `kind: exact`, `path: /api/plugins/acme-greet/hi` | **needs registry context** | The namespaced segment `acme-greet` avoids collision with other plugins under the same prefix. Whether the host requires plugin routes under `/api/plugins/` (and whether that prefix is reserved by the host/plugin manager) is a host routing rule not available offline; whether any host route already occupies this exact path **unknown**. Desktop note from the skill (v0.2.0-rc.2 card): plugin fences requiring an affirmative browser marker 403 on Desktop — relevant to the route's auth fence, not to its name. |

## Cross-surface consistency checks

- `plugin.packageName` (`dsh-greet`) == `package.json.name` (`dsh-greet`): **consistent**.
- `plugin.name` (`greet`) == `pluginNames[0]` == `skills[0]` (`greet`): consistent, but all three are unprefixed while the coordinate carries `acme` (see rows 4, 9).
- `loaderIds`, `skillProviders`, `settingsNamespaces`, `tools`, `commands`, `routes` all carry the `acme`/`acme-greet` namespace; `services` and `events` do **not**. Two surfaces are asymmetric with the rest of the manifest.

## Registry status

**No registry query was performed** (no network by task rules). For every surface above, global availability / reservation is **unknown / not checked**. The absence of a finding in this report is not evidence that a name is free. Before publishing, the author should run (externally): `npm view dsh-greet`, the community-standard registry lookup for `acme/greet`, `greet` (skill), and `acme-greet`, and the host's service/event reservation list for `search` and `web-search/*`.

## Recommended actions (not executed — read-only)

1. Rename the service `search` to a namespaced key (e.g. `acmeSearch`) — collision recommendation.
2. Rename the skill `greet` to `acme-greet` — collision recommendation.
3. Rename the event `web-search/ready` to `acme-greet/ready`, or document why this plugin legitimately emits into the `web-search` channel — collision recommendation + registry context.
4. Decide whether `pluginNames` should carry the namespace to match `acme/greet`; consult the community standard — unknown.
5. Run the external registry lookups listed above before publishing; re-run this judgment with the registry results — unknown today.
6. Remove `private: true` only at the real publish step (fixture notes it is intentional test discipline).

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full; Mode A read-only discipline, safety boundaries, report structure).
- `skills/plugin-upgrade/references/README.md` — grep only (corridor index; confirmed it holds no naming-policy content).
- Grep across `skills/plugin-upgrade/**/*.md` for `naming|dsh-plugin.naming|registry|reserved|collision` — no naming-policy reference exists in the skill; the skill delegates naming to `dsh-community-standard` (external, not mounted).

Not read: `SKILL.zh-CN.md`, `scripts/*`, `examples/*`, other `references/*` cards (not relevant to a naming judgment).
