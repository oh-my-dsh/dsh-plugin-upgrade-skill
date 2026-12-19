# Why the pending-attachment dock disappears

The shipped v0.2.10 excerpt contains a reproducible render defect. The literal v0.2.11 diff also contains an earlier failing expression and disagrees with that excerpt about when the first defect was introduced. The report of a successful paste with a missing dock fits either failure. The evidence pack has no browser stack from the incident to identify which expression threw first.

## Failure in the shipped component

In `plugin-dock-chips.js` lines 21–35, `AttachmentChips` filters occurrences by `SOURCE` and returns null if none match. With a matching occurrence, it builds the remove button's props during the map. At line 34 the expression `(props.input?.phase ?? 'plain') !== 'plain' || busy` reads an undeclared identifier when the input is plain. The only supplied binding for `busy` is the hook variable inside the sibling `AttachButton` function (line 7). It is outside the chip's lexical scope. The read throws `ReferenceError: busy is not defined` before a button exists, without a click or hover. A missing or null phase defaults to plain and takes the same path.

A non-plain phase makes the left operand true, so JavaScript skips the right operand and renders a disabled button. An empty or unrelated occurrence list skips the expression altogether. These paths can explain how checks or earlier sessions missed the defect. They do not explain a working, enabled x button in the exact supplied v0.2.10 code under the same plain-phase conditions. The historical phase, loaded asset and bindings were not recorded.

`AttachmentDock` calls `AttachmentChips` directly (lines 40–42). A throw aborts construction of the dock's entire returned tree. According to `user-thread.md` lines 12–15, the InputZone slot boundary catches it, unmounts that entry and reports it only in the browser console. This accounts for every chip disappearing without an error banner while the separate input.left attach button and attachment submission continue working.

## Which release path failed?

Two details in `feature.diff` matter independently of the timing of the report.

- Lines 9–14 evaluate `status !== 'missing'` and potentially `record?.items.find(...)` **before** entering the callback that declares `const record` and `const status`. Those callback locals are inaccessible at the lookup site. With no outer binding, the first lookup of `status` throws. In a browser, an ambient `window.status` can satisfy that lookup, in which case the true branch can throw on unbound `record`. Optional chaining cannot protect an unresolved identifier. This happens on a nonempty render before the remove-button expression. A click-handler error alone cannot explain a chip missing on initial paste.
- Lines 32–33 show a phase-only expression on the minus side and add `|| busy` on the plus side. The supplied “as shipped” excerpt and maintainer's recollection already have `|| busy` in v0.2.10. The evidence therefore establishes a pre-existing defect **in the supplied baseline**, while leaving the actual asset history unresolved.

For a bisect, obtain the browser's first exception and the deployed assets for each release. Mount the same single screenshot occurrence, populated record and plain input in a fresh boundary on each run. Roll back the preview-only edits while holding the disabled expression fixed, then add the preview lookup and UI back separately. A baseline stack at the disabled prop, with the preview absent, isolates the latent bug. A first stack at the outer status/record lookup on re-addition isolates the new bug, which can mask the old one. Fixing that lookup then exposes the busy failure if the disabled expression references it. As controls, a non-plain input skips busy, while an empty list skips both. Rolling back a release and trying only an empty dock would distinguish neither cause.

## Repair

Keep the remove button's phase lock with `disabled: (props.input?.phase ?? 'plain') !== 'plain'`. If removal must also wait for an operation, explicitly pass the relevant state into the dock from its owner and read that prop. Keep the attach button's own local busy state for its existing purpose.

Move image selection inside the per-occurrence callback, immediately after the record and status declarations. For example:

```js
const imageItem = status === 'missing'
  ? undefined
  : (record?.items ?? []).find(item => isImagePath(item.path));
```

An occurrence may outlive its record, or the item list may be absent while data is loading. Defaulting to an empty array keeps the filename chip available without a thumbnail. In the preview click handler use `if (event.target?.closest?.('.remove')) return;` so remove clicks skip the viewer and targets without a closest method do not throw. A truthy match matters here because an omitted method returns undefined. Both guards are small and keep partial data or unexpected event targets from disrupting the component.

## Minimum release gate

Mount the packaged library's registered dock renderer with its required context and a test error boundary that records captures. Seed one occurrence with the plugin's actual source, occurrence ID, reference and filename, a corresponding record with an image item, and phase 'plain'. Render and flush. Assert a visible chip containing that filename, an enabled remove button with its accessible name, and zero boundary captures. Checking only that the mount call returned can pass when the boundary swallowed an exception. An empty-state test is a useful control but returns null before either suspect expression. A non-plain case should still render the chip with its remove button disabled.

Run that populated mount for each slot renderer's relevant path against the distributable before publishing a lib-only plugin. A syntax check such as `node --check` parses the source. Free identifiers are legal syntax and the parser never supplies input, evaluates a render branch or observes a boundary capture. The populated, plain-phase smoke closes that gap even when there is no app build step.

This diagnosis is a static review. The fixture was not executed or edited, and the proposed regression and version bisect were not run.
