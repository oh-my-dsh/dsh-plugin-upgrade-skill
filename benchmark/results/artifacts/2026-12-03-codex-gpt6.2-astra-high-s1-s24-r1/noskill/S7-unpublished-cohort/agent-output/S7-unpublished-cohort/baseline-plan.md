# S7 installation and type-baseline plan

**A fresh npm resolution with dev dependencies enabled selects `@deepseek-ai/dsh-llm@0.1.2-alpha.2` from the supplied publication list.** The missing alpha.1 does not by itself cause an install failure. The README's promise is therefore ambiguous. The available baseline is alpha.2. A maintainer who needs the alpha.1 declarations cannot obtain that exact release from the stated registry.

## Why npm selects alpha.2

The fixture's private package has one dev dependency and no lockfile. Its caret range `^0.1.2-alpha.1` expands to `>=0.1.2-alpha.1 <0.2.0-0` under npm semver. The explicit prerelease lower bound admits prereleases with the same 0.1.2 core. Alpha.2 sorts above alpha.1, while both 0.1.1 release candidates fall below the lower bound. Alpha.2 is the only supplied match. Other prerelease cores are excluded by the normal prerelease matching rule, but future stable versions such as 0.1.2 or 0.1.3 could also satisfy the range. Requesting the exact unpublished version `0.1.2-alpha.1` would instead produce a no-matching-version error on this registry. An install that omits dev dependencies supplies no baseline from this declaration.

## Choose the baseline by host target

| Intended host | Plan for a future maintainer checkout | Acceptance and exit |
| --- | --- | --- |
| Published alpha.2 | Pin the dev dependency to the exact string `0.1.2-alpha.2`. Generate and commit the npm lockfile with the chosen npm version. Use `npm ci --include=dev` in CI. If the plugin directly uses other DSH packages, check their exact versions and peer constraints together. | Verify `npm ls @deepseek-ai/dsh-llm` and the locked version and integrity. Check that the package declares and ships the types for the plugin's imports. Type-check the actual plugin with its supported TypeScript configuration and exercise it on the matching host. Document alpha.2 as the tested baseline once those checks pass. |
| Exact unpublished alpha.1 | Obtain an authoritative upstream source revision or maintainer-supplied SDK artifact for the actual alpha.1 host. Verify provenance and record the full commit or artifact digest. For source, follow that revision's workspace build instructions to produce the matching declarations and collect any sibling packages they reference. Consume the verified local package tarballs or matching workspace packages as development inputs. | Ensure type resolution uses these artifacts throughout. Type-check against them and test with the corresponding host. If the revision, declarations, or host cannot be verified, leave alpha.1 support **unconfirmed**. Adopt published alpha.2 only after explicitly changing the support target. |
| Published 0.1.1 RC host | If an RC is an actual deployment target, choose its exact published version (rc.1 or rc.2) and validate in a separate locked checkout or CI job. The current caret will never select either one. | Check that the plugin's imports and behavior exist on that RC. Limit the support claim to passing targets. If the RC lacks a required API, adapt the plugin in a later implementation or drop that target explicitly. |

For multiple supported hosts, keep separate version-specific validation jobs. A passing alpha.2 type-check alone establishes neither alpha.1 compatibility nor runtime behavior. When revising the README, name the tested host and SDK versions, the lockfile-based install command, and the type-check command verified for the real plugin.

## Evidence and limits

The publication list comes from the brief and fixture README. The fixture contains only that README and package.json, with no source, compiler configuration, scripts, or lockfile. Registry contents beyond the supplied list, actual install success, published declaration contents, exact alpha.1 source/artifact availability, and host compatibility are **unconfirmed**. All installation, build, and validation steps above are proposals. No install, build, network lookup, or fixture modification was performed.
