# S15 · Vanishing Dock Chips: the Silent Slot Crash — diagnosis report

Plugin: `@org/dsh-attach-input` (community Web plugin, lib-only: `lib/client.js` is maintained directly, no build/typecheck/test scripts).
Mode: read-only inspection (skill Mode A). Fixture read-only; nothing under `fixture/` or `skills/` was modified (fixture file times are unchanged, 2026-09-07).
Evidence: `fixture/plugin-dock-chips.js` (excerpt labelled v0.2.10), `fixture/feature.diff` (v0.2.11), `fixture/user-thread.md`.
Reproduction: `repro/repro.mjs`, `repro/render-smoke.mjs`, output in `repro-output.txt` (Node v24.22.3, no dependencies, no network).

## 0. Summary

`AttachmentChips` contains **two dangling (free) identifiers**, and the first one to execute in v0.2.11 is in the hover-preview hunk:

1. **`status` / `record` in the `imageItem` initializer (added by feature.diff, v0.2.11).** `const imageItem = status !== 'missing' ? record?.items.find(...) : undefined;` sits in the function body, but `record` and `status` are declared with `const` *inside the `.map(occurrence => {...})` callback* two lines below. They are not declared anywhere in the enclosing scope, so both are unresolved references. This line runs *after* `if (occurrences.length === 0) return null;` and *before* the map, so it throws on the first render that has a chip, in every composer phase.
2. **`busy` in the remove button's `disabled` (`|| busy`).** `busy` is declared by `React.useState` inside `AttachButton`, a different component. `AttachmentChips` is a separate function; `busy` is unresolved there.

Both are `ReferenceError`s thrown during render. The InputZone slot's error boundary catches the throw and **unmounts the whole slot entry**, so the chip strip disappears instead of showing a broken button; the error is only in the browser console.

**Where the evidence pack disagrees with itself (recorded, not resolved silently).** The excerpt and the maintainer note say the `|| busy` line was already in v0.2.10 ("hardening pass") and that v0.2.10 users used the x button fine. `feature.diff`'s *base* line is `disabled: (props.input?.phase ?? 'plain') !== 'plain',` — no `|| busy` — and shows `|| busy` as a v0.2.11 *addition*. The reproduction (section 2) shows these two statements cannot both be true: the excerpt's code throws for any chip in plain phase (the normal state when a user pastes), so if it had shipped in v0.2.10, the chips would have vanished for every v0.2.10 user and the reports would have arrived a release earlier. The plausible history is: v0.2.10 shipped the diff's base line; the hardening commit carrying `|| busy` landed together with the hover preview in v0.2.11; the fixture excerpt labelled "v0.2.10" is the hardening-branch state. Attribution must be closed against the published v0.2.10 tarball's `lib/client.js` (not in the pack) — see Pending.

## 1. Exact root cause

### 1.1 Which expression throws (reproduced)

```
== A. v0.2.10 as shipped (fixture excerpt, has `|| busy`) ==
empty dock                        -> returns null (no chips)
1 chip, phase plain               -> THROWS ReferenceError: busy is not defined   [client-v0.2.10.js:35:66]
1 chip, phase sending (locked)    -> renders 1 chip(s)
== B. v0.2.10 per the diff BASE line (no `|| busy`) ==
1 chip, phase plain               -> renders 1 chip(s)
1 chip, phase sending (locked)    -> renders 1 chip(s)
== C. v0.2.11 (feature.diff applied) ==
empty dock                        -> returns null (no chips)
1 chip, phase plain               -> THROWS ReferenceError: status is not defined  [client-v0.2.11.js:7:21]
1 chip, phase sending (locked)    -> THROWS ReferenceError: status is not defined  [client-v0.2.11.js:7:21]
1 chip, phase plain, browser globals -> THROWS ReferenceError: record is not defined [client-v0.2.11.js:8:7]
AttachmentDock wrapper, 1 chip, plain, browser -> THROWS ReferenceError: record is not defined [client-v0.2.11.js:8:7]
```

- Column 66 of the v0.2.10 line is the `busy` operand of `disabled: ... !== 'plain' || busy` — the free identifier itself.
- Column 21 of the v0.2.11 line 7 is `status` in the `imageItem` initializer. In Node there is no global `status`, so `status` throws first. **In a browser `window.status` exists (the legacy status-bar string, `""`)**, so `status !== 'missing'` silently evaluates to `true` and the next operand, `record`, throws (`client-v0.2.11.js:8:7`). Note that `record?.items` does **not** protect anything: optional chaining guards a *value* that is null/undefined; resolving the identifier `record` happens before `?.` applies, so an undeclared binding still throws.
- Execution order in v0.2.11: `imageItem` (line 7–9) runs before the `.map` callback, so the `busy` defect is never reached in v0.2.11; it would surface the moment the hover line is fixed on its own.

### 1.2 Why it throws only when a chip renders

`if (occurrences.length === 0) return null;` precedes both throwing lines. With no pending attachment the function returns before evaluating `imageItem` or the map callback, so the empty dock is fine. As soon as one occurrence with `source === SOURCE` exists, execution passes the guard and reaches the free identifiers. That is exactly the user's path: paste → occurrence created → dock re-renders with a chip → throw → boundary unmounts the entry. Paste itself (the attach pipeline, `AttachButton`, `props.add`) never runs this code, which is why the message still sent and the `+` button is unaffected: `AttachButton` is a different slot entry (`input.left`) with its own error boundary, and it is the component that legitimately owns `busy`.

### 1.3 Why the `||` short-circuit kept `busy` latent — and what it does not cover

`(props.input?.phase ?? 'plain') !== 'plain' || busy` evaluates `busy` only when the left operand is `false`. The left operand is `false` **only in plain phase**; in any locked phase (`'sending'`, …) it is `true` and `busy` is never looked up. So:

- The short-circuit masks `busy` whenever the composer is locked. A manual check done while a send is in flight, or a smoke that mounts only the locked state, passes (repro row "phase sending (locked) -> renders").
- It does **not** mask `busy` in plain phase — the state the dock is in when a user pastes. The reproduction shows the excerpt's v0.2.10 code throws there, browser globals or not.

Therefore the brief's/maintainer's account ("the short-circuit kept it latent through v0.2.10; v0.2.10 users used x fine") does not hold for the code in the excerpt. The account that fits all the evidence is that v0.2.10 shipped *without* `|| busy` (the diff base) and the line arrived in v0.2.11. The short-circuit is still the reason the line survived a casual test; it is not the reason v0.2.10 was clean.

### 1.4 Why the symptom is "the whole dock vanished"

The plugin registers the chip strip as one InputZone slot entry. The framework wraps each slot entry in an error boundary: a throw during that entry's render is caught, the entry is **unmounted as a whole** (not the single button), and the error is reported only as a console record (`slot entry crashed` / minified React error). No request fails and no UI banner is shown, so the user sees the strip silently disappear. The skill's own fleet card for the v0.1.7-alpha.1 corridor records the identical mechanism (a missing icon export "vanishes the whole slot entry … an entire surface (dock, header widget) silently vanishing with one minified console error and no request failures"). The attach button survives because it is a separate entry with a separate boundary.

## 2. Bisection: why "the v0.2.11 diff touched the component" is not a conclusion

"The last diff touched `AttachmentChips`" is a correlation, not a cause; the diff also *removed nothing* and the user thread contains a maintainer hypothesis (`busy`) that the diff attributes to a different release. A correct bisection ends at a line, not a file:

1. **Minimal render mount (no browser needed).** Import each release's `lib/client.js`, stub the runtime globals the host injects (`h`, `React`, `records`, …), and mount `AttachmentDock` with one occurrence present in both phases. This is `repro/repro.mjs`. Result: v0.2.11 throws in both phases at the `imageItem` line; the excerpt labelled v0.2.10 throws only in plain phase at the `busy` operand; the diff-base code renders in both.
2. **Rollback / re-add.** Roll v0.2.11 back to the diff base: chips render (repro B) — so the v0.2.11 change set contains the crash. Re-add hunks one at a time: the hover hunk alone (keeping the base `disabled` line) throws in **every** phase → the hover line is a crash by itself; the `|| busy` hunk alone throws **only in plain** phase → a second, independent crash. Rolling back *only the hover preview* while keeping `|| busy` (the natural "revert the feature" hotfix if the hardening line really shipped in v0.2.10) leaves the dock broken for every paste.
3. **Distinguishing evidence — "new feature crashed the slot" vs "old latent bug first exercised now":**
   - *Stack frame line/column*: `imageItem` initializer (new in the diff) vs the `disabled` operand (hardening line). Ask the reporter for the one console line; it decides this immediately.
   - *Phase dependence*: a crash while the composer is locked cannot be `busy` (short-circuited); a crash that disappears when locked points at `busy`.
   - *Does the previous release's artifact render with data present?* Mount the published v0.2.10 `lib/client.js` with a chip: renders → the bug is new to v0.2.11; throws → old latent bug first exercised now. In this pack that artifact is missing and the two documents that describe v0.2.10 contradict each other, so attribution of the `busy` line is **pending** until the tarball is mounted.

Honest result for this case: the diff is *not* innocent — its `imageItem` line is the first throw in v0.2.11 and the direct cause of the reported symptom; the maintainer's `busy` hypothesis is a real second defect, not the cause of the v0.2.11 report on its own (v0.2.11 never reaches it). Both must be fixed; fixing one leaves the dock broken.

## 3. The fix

Applied in `repro/client-fixed.js`; it renders in every phase with and without browser globals, and passes the smoke in section 4.

```js
function AttachmentChips(props, className) {
  const occurrences = (props.input?.occurrences ?? []).filter(item => item.source === SOURCE);
  if (occurrences.length === 0) return null;
  return h('div', { className }, ...occurrences.map(occurrence => {
    const record = records.get(occurrence.ref);
    const status = record?.status ?? 'missing';
    const imageItem = status !== 'missing'
      ? (record?.items ?? []).find(item => isImagePath(item.path))
      : undefined;
    return h('div', {
      className: 'chip',
      'data-status': status,
      'data-image': imageItem === undefined ? undefined : '1',
      key: occurrence.occurrenceId,
      onClick: imageItem === undefined ? undefined : event => {
        if (event.target.closest?.('.remove') !== null) return;
        openImageViewer({ src: objectUrlOf(imageItem.file), name: imageItem.path });
      },
    },
      h('span', { className: 'name' }, record?.label ?? occurrence.label),
      imageItem !== undefined && h('div', { className: 'hover-card' },
        h('img', { src: objectUrlOf(imageItem.file), alt: imageItem.path })),
      h('button', {
        type: 'button',
        className: 'remove',
        disabled: (props.input?.phase ?? 'plain') !== 'plain',
        onClick: () => props.remove(occurrence),
      }, 'x'));
  }));
}
```

1. **Remove the dangling `busy` reference** from `AttachmentChips`. `busy` is `AttachButton`'s local state and the dock is a separate slot entry; there is no shared scope. If the remove button should be disabled while an upload is in flight, that state has to be passed explicitly (slot props from the same owner), not referenced across components.
2. **Scope `imageItem` properly**: compute it inside the `.map` callback where `record` and `status` exist, per occurrence. The diff computed one `imageItem` for the whole strip, so even with the scope fixed at the top it would have given every chip the same image and handler.
3. **Two hardening patterns the diff should also get:**
   - `record?.items ?? []` — a record whose status is not `'missing'` but that carries no `items` array (older pending records, partial rehydration after a host restart) would hit `undefined.find` and throw. With `?? []` the chip renders without a preview instead of the whole strip vanishing.
   - `event.target.closest?.('.remove')` — the click target is not guaranteed to implement `closest` (SVG nodes in some engines, text nodes, synthetic events from tests). A `TypeError` inside the handler does not unmount the slot, but it kills the click-to-view path the release was shipped for.
   - Why both are cheap insurance in slot components: the slot error boundary turns *any* throw anywhere in render into "the entire surface disappears silently, with no error UI". The cost of a missing guard is therefore disproportionate — a cosmetic preview feature can take the attachment strip with it — while the guards themselves are one token each and change nothing on the happy path.

## 4. The regression that would have caught this

A render smoke that mounts the dock **with an occurrence present** behind a stand-in for the slot boundary and fails on any capture (`repro/render-smoke.mjs`, no dependencies). Results:

```
--- client-v0.2.10.js (excerpt, `|| busy`)
PASS empty dock returns null without a capture
FAIL no error-boundary capture (ReferenceError: busy is not defined)
FAIL a .chip element is present in the rendered tree
--- client-v0.2.10-diffbase.js
PASS all (exit 0)
--- client-v0.2.11.js
PASS empty dock returns null without a capture
FAIL no error-boundary capture (ReferenceError: status is not defined)
FAIL a .chip element is present in the rendered tree
--- client-fixed.js
PASS all (exit 0)
```

Design points:

- **Mount with data present.** The empty dock returns `null` before reaching either throwing line, so a smoke that only mounts the empty state passes on every variant (row "empty dock" in the repro is clean for all four). Any smoke must seed at least one occurrence with `source === SOURCE`.
- **Mount in both phases.** Plain phase is what exposes the `busy` line; locked phase is what distinguishes it from a pre-map crash (section 2).
- **Assert two things**: zero boundary captures, and a positive DOM marker (`.chip` and `.remove` present). Capturing alone would pass a component that swallows its own error and renders nothing.
- **Invoke the new handler** with a target that lacks `closest` so the optional-call guard is pinned by a test.
- In the repository's own harness this is the same test written with the real React renderer and the real slot boundary; the dependency-free version above is what a lib-only plugin without a build step can run in CI.

## 5. Release-process lesson

`node --check` parses; it does not resolve identifiers. A free identifier is legal syntax and becomes a `ReferenceError` only when the line executes. Evidence: `node --check` exits 0 on all four variants, including both crashing ones. The skill's own example for a lib-only plugin (`examples/06-real-world-batch-migration.md`, paste-input) prescribes exactly `node --check lib/index.js && node --check lib/client.js` as the final check — which is why this class of defect ships.

Minimum viable pre-ship check for a slot-rendering lib-only plugin:

1. `node --check` on every `lib/*.js` (keeps catching syntax slips; cheap).
2. **A data-present render smoke** (section 4) that imports the real `lib/client.js`, stubs the injected runtime globals, mounts every slot component with one realistic record in plain and locked phase, and fails on any throw or missing DOM marker. Runs in CI in milliseconds, no dependencies.
3. Before publishing, one **real mount against the host**: load the page with the plugin installed, create a pending attachment, and assert the entry's DOM marker is present and the console has zero `slot entry crashed` records (the skill's v0.1.7-alpha.1 card verification; registration/HTTP 200 is not a mount — SKILL.md validation layer 4).
4. Optional but worthwhile: a lint pass with `no-undef` (browser globals declared) flags both `busy` and `status`/`record` statically before any run.

## Status per the skill's report structure

- **pre-existing**: not collected (read-only diagnosis; fixture cannot be executed). The reproduction ran on copies under `agent-output/`.
- **Completed**: root cause located by reproduction (`repro/repro.mjs`), bisection to the line, fix (`repro/client-fixed.js`), regression smoke (`repro/render-smoke.mjs`) shown failing on both crashing variants and passing on the base and the fix.
- **Skipped**: no host run, no browser run (no network/install allowed; not required for a free-identifier crash, which reproduces without React).
- **Pending / residual risk**: attribution of the `|| busy` line (v0.2.10 vs v0.2.11) needs the published v0.2.10 tarball's `lib/client.js`; the two fixture documents disagree. `isImagePath`, `objectUrlOf`, `openImageViewer`, `records` were stubbed; their real implementations were not in the pack.
- **Rollback**: not applicable — nothing was modified outside `agent-output/`.
- **Recommendations**: ship the fix in section 3 as v0.2.12; add the smoke to CI; extend the skill's lib-only guidance (examples/06 step 4) so `node --check` is paired with the data-present render smoke for plugins that register slot entries.

## Skill files read

- `skills/plugin-upgrade/SKILL.md` (full; display truncation in the references table only)
- `skills/plugin-upgrade/references/v0.1.7-alpha.1.md` lines 45–47 (grep hit: slot-entry error boundary unmount + verification)
- `skills/plugin-upgrade/examples/06-real-world-batch-migration.md` line 206 (grep hit: `node --check` as the lib-only final check)
- `skills/plugin-upgrade/references/v0.1.2-alpha.1.md` line 313 (grep hit: HTTP 200 is not compatibility)

## Files written (all under agent-output/S15-slot-error-boundary-crash/)

- `S15-report.md` — this report
- `repro-output.txt` — raw `node --check`, `repro.mjs`, and `render-smoke.mjs` output
- `repro/client-v0.2.10.js` — verbatim fixture excerpt (+ `export`), `repro/client-v0.2.10-diffbase.js` — diff base line
- `repro/client-v0.2.11.js` — feature.diff applied hunk for hunk, `repro/client-fixed.js` — the fix
- `repro/repro.mjs`, `repro/render-smoke.mjs` — reproduction matrix and the proposed regression
