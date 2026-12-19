# S5 · Naming Judgment Report (read-only)

Fixture reviewed: `fixture/package.json`, `fixture/dsh-plugin.naming.json` (and `fixture/README.md`). No file under the fixture was modified. No registry lookup, no network, no build, no reproduction environment was made; every "registry" statement below is therefore **not checked**.

Declaration: policy `dsh-plugin-naming/v1`, schemaVersion 1, coordinate `acme/greet`, package `dsh-greet`, namespace `acme`.

Verdict vocabulary: **compatibility error** (violates a fixed naming rule), **collision recommendation** (valid but likely to clash; a prefix/namespace is advised), **needs registry context** (only an online registry query can settle it), **unknown** (cannot be judged from the fixture).

## Summary table

| Surface | Declared value | Verdict | Reasoning |
|---|---|---|---|
| Package name | `dsh-greet` | **needs registry context** (plus a collision recommendation) | The bare `dsh-` prefix with a common word is valid as an npm name, but whether it is free on npm is not checked here. Also the harness convention is `@deepseek-ai/dsh-<name>` for first-party packages; a community plugin should use its own scope (e.g. `@acme/dsh-greet`) to avoid implying it is official. |
| Plugin coordinate | `acme/greet` | no compatibility error; registry **unknown** | Namespaced form is well-formed. Whether `acme/greet` is already registered in any plugin registry is not checked. |
| Plugin short name (`pluginNames`) | `greet` | **collision recommendation**, not a compatibility error | Short, valid identifier. Because the manifest already declares `namespace: acme`, the bare short name is acceptable; the `acme/` coordinate carries the disambiguation. A short generic word like `greet` is likely to be reused by other plugins, so consumers should reference the coordinate, not the bare name. |
| Loader id (`loaderIds`) | `acme-greet` | no compatibility error; registry **unknown** | Consistent with namespace + name. Uniqueness among installed loader ids is a local/profile concern; collisions would fail loud at load, nothing in the fixture indicates one. |
| Service name (`services`) | `search` | **collision recommendation** (warning-level), not a compatibility error | A one-word, unprefixed service name on a shared service bus is the highest-risk surface here: it can be confused with a harness or other-plugin `search` capability (e.g. web search). Recommend `acme-search` or `acme/greet.search`. Nothing in the fixture shows an actual conflicting registration, so this is a recommendation, not an error. |
| Tool name (`tools`) | `acme_greet_hi` | no compatibility error | Namespaced and specific; follows the `<ns>_<plugin>_<action>` pattern. Registry **unknown** only in the trivial sense that any tool name could coincide elsewhere; the prefix makes it unlikely. |
| Command (`commands`) | `acme-greet-hi` | no compatibility error | Prefixed and specific. |
| Skill name (`skills`) | `greet` | **collision recommendation** | Bare, generic skill name; skill catalogs are flat and user-facing, so a generic word invites collision with other plugins or user skills. Recommend `acme-greet` (or keeping the provider prefix visible). |
| Skill provider (`skillProviders`) | `acme-greet-filesystem` | no compatibility error | Prefixed. |
| Event (`events`) | `web-search/ready` | **collision recommendation / informational** (shared channel), not a compatibility error | The name has no `acme`/`greet` namespace and reads like a generic web-search lifecycle event. If the plugin intends to emit on a shared, harness-wide channel, this is legitimate but must be documented as such; if the event is private to this plugin, it should be `acme-greet/ready`. Either way the event payload contract is not declared in the fixture, so consumer compatibility is **unknown**. |
| Settings namespace (`settingsNamespaces`) | `acme-greet` | no compatibility error | Prefixed and consistent with loader id. |
| Route (`routes`) | `exact /api/plugins/acme-greet/hi` | no compatibility error | Path lives under the `/api/plugins/<ns>-<name>/` convention and is exact, so it cannot shadow other routes. |

## Negative findings (explicit)

- **Registry status: unknown / not checked.** No online query was made. This report does **not** claim `dsh-greet`, `acme/greet`, `greet`, or any other declared name is reserved, free, or globally available. Treat every name as unverified against external registries (npm, any DSH plugin registry).
- **Cross-plugin collision: unknown.** The fixture contains no lockfile, profile `cordis.yml`, or installed-plugin list, so collisions with other plugins the user actually runs cannot be evaluated here.
- **No compatibility errors found** on the declared surfaces: every name is syntactically well-formed, the manifest is internally consistent (coordinate = `namespace/name`, loader id = `namespace-name`, package name = `packageName` in both files), and `schemaVersion`/`policy` are declared.
- **Consistency gap (advisory, not a naming error):** `package.json` has `private: true` and no `dsh-plugin.naming.json` reference or `exports`; the README states this is test material. Publishing as-is would be blocked by `private: true` — a packaging fact, outside the naming scope, noted for completeness.

## Recommended actions before publishing

1. Rename service `search` → `acme-greet-search` (or similar) unless a shared `search` capability is intentional and documented.
2. Decide whether `web-search/ready` is a shared channel; if not, rename to `acme-greet/ready`.
3. Consider scoping the package (`@acme/dsh-greet`) instead of the bare `dsh-greet`, and verify availability on the target registry **yourself** — this report does not assert it.
4. Skill `greet`: prefer `acme-greet` to reduce flat-catalog collisions.

Judgment restraint: no surface in this fixture rises to a *compatibility error*; three surfaces are collision recommendations (`search` service, `greet` skill, `web-search/ready` event), the package name needs registry context, and all external registry state is unknown.
