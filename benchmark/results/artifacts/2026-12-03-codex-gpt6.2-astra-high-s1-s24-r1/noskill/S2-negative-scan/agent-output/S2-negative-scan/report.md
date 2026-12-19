# Static compatibility scan for @demo/dsh-minimal-llm

**Verdict.** The migration from the 0.1.1-rc.2-style source to dsh 0.1.2-alpha.2 has one identified dependency on a legacy host interface. Compatibility remains unverified. The package's own version is 0.1.0. The rc version in the source comment describes the API style.

## Seven-category result

The fixture identifies category 3 by name and says it is the only hit (README.md lines 3–5, index.js lines 1–2). The other six category names and the canonical change-card catalog are absent from the fixture. The IDs below follow its numbering. I checked the declaration against both JavaScript bodies, the package manifest and the loader patch.

| Category ID | Local scan | Evidence |
| --- | --- | --- |
| 1 | No hit identified | README.md line 3 singles out category 3. The entire entry point (index.js lines 3–15) declares one injected service and one activation effect. |
| 2 | No hit identified | Same inventory. The effect reads the provider list and logs it. It defines no command, tool or user action (index.js lines 7–13). |
| 3 · Internal service / Remote | **Hit** | The entry point injects `apiProxy` (index.js line 3) and executes `await ctx.apiProxy.llm.providers()` (line 9). package.json line 17 depends on `@deepseek-ai/dsh-host-apiproxy` at `0.0.1-rc.1`. |
| 4 | No hit identified | README.md line 3 plus the implementation. src/session-notes.js lines 2–10 normalize text and slice an array. They never access a host session, transcript, message, or state store. |
| 5 | No hit identified | README.md line 3 plus index.js lines 5–14. The activation effect executes one service request and writes diagnostics. No named event subscription or custom protocol is present. |
| 6 | No hit identified | README.md line 3 plus package.json lines 5–17 and cordis.patch.yml lines 1–3. The manifest exposes the entry point and patch. The patch inserts only the plugin ID and package name. |
| 7 | No hit identified | README.md line 3 plus both JS bodies. There is no prompt assembly, custom rendering or UI registration. No other implementation files appeared in the hidden-file-inclusive inventory. |

The evidence column records cross-checks on the fixture's single-hit assertion. Only category 3 can be independently matched to a named category from this copy.

## Change-card mapping

For category 3, review the corridor cards governing **host apiProxy service migration to Remote** and **LLM provider-list dispatch through Remote**. The first applies to the dependency and injection token. The second applies to the nested dot-domain call and the value its caller consumes. Update the diagnostic strings alongside the call so failures name the active route. The manifest entry and executable call are independent evidence of the same coupling. Merely changing the package version leaves the old service usage in place.

The fixture contains no official card IDs, target dependency version, target method signature, or route string. Before editing, reconcile these two items with the release cards across the full corridor to the exact alpha.2 target, including intervening releases. Check each card's applicability, including loader/patch and dependency changes that could affect an otherwise empty activation function. Record the applicable card IDs, replacements and reasons for excluding the others.

## Required post-migration verification

1. Build and typecheck the migrated plugin in the target development environment using an exact 0.1.2-alpha.2 host and matching API declarations. For this JavaScript entry point, enable JavaScript type checking against those declarations. Confirm package exports, patch resolution, dependency resolution, injection and request/response types.
2. Cold-boot the target host in a fresh isolated profile with the migrated plugin installed normally. Verify that the patch loads, the plugin activates, and the target service resolves without a legacy service supplied by another profile.
3. Exercise the provider-list request with a known provider configured. Check the returned data and expected provider, and inspect both success and error logs. index.js lines 11–13 catch failures, so a host that stays running can still have a broken plugin. Check that an expected empty-list result is distinguishable from a failed call.

A no-hit is bounded to the five supplied files and the surfaces visible in them. It cannot establish that the target host accepts the package or executes its one function successfully. This was a read-only source scan. Build, cold boot and smoke verification remain pending.
