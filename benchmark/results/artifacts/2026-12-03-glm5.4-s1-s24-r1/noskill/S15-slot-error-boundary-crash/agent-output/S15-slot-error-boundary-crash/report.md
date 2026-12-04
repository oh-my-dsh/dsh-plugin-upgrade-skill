# S15 · Vanishing Dock Chips — Root-cause report

Plugin: `@org/dsh-attach-input` v0.2.10 → v0.2.11. Evidence: `plugin-dock-chips.js` (v0.2.10 as shipped), `feature.diff` (v0.2.11), `user-thread.md`.

## 1. Root cause

**Throwing expression** — `plugin-dock-chips.js:34` (v0.2.10), inside `AttachmentChips`:

```js
disabled: (props.input?.phase ?? 'plain') !== 'plain' || busy,   // <-- free identifier
```

`busy` is not declared anywhere in `AttachmentChips`. It is declared only in `AttachButton` (`const [busy, setBusy] = React.useState(false)`, line 7), which is a separate component; a `const` inside another function is not in scope. There is no module-level `busy`, no prop named `busy`, and no import — so `busy` is a **free identifier**: a non-strict-mode read would resolve to `window.busy` (undefined), but a bundled ESM client runs in strict mode, where an unresolvable identifier reference throws `ReferenceError: busy is not defined` at the moment the expression is evaluated.

**Why it throws only when a chip renders** — line 23 is an early return:

```js
if (occurrences.length === 0) return null;
```

The `disabled` expression is only evaluated inside the `occurrences.map` callback, which runs only when there is at least one attachment occurrence. The empty dock (no pending attachments — i.e. the state the plugin is in on every fresh composer, and the state a smoke test with no data exercises) returns `null` before reaching the line. So the bug is dormant until the first chip is actually rendered; then it throws on every render.

**Why `||` kept it latent through v0.2.10** — JavaScript `||` short-circuits: the right operand is not evaluated when the left is truthy.

- While the input is **not** in `'plain'` phase (`(props.input?.phase ?? 'plain') !== 'plain'` → `true`), `||` returns `true` and never touches `busy`. No throw.
- While the input **is** in `'plain'` phase, the left operand is `false`, `||` evaluates the right operand → `ReferenceError`.

So in v0.2.10 the crash condition was "a chip renders **while** phase is `plain`". The maintainer note says v0.2.10 users used the x button fine — that is consistent with the bug existing in v0.2.10: a user who only ever had the dock visible while the composer was in a non-plain phase (e.g. the attachment was pending while the composer was in a "confirm"/"sending"-adjacent phase) never hit it, and the reporter population that did was zero or silent. The v0.2.10 hardening pass added the phase guard *and* the `busy` reference together; the phase guard made the throwing operand reachable only in the plain phase, which is precisely the phase you are in after a paste completes. That is the latency mechanism — not a v0.2.11 regression.

Note also what the v0.2.11 diff did to the *throwing* line: nothing. The `-`/`+` pair on the `disabled` line in `feature.diff` is identical on both sides (`!== 'plain' || busy`), the diff only reformats the `h('div', …)` call from positional to object props. The crash line was carried over verbatim.

**Why the whole dock vanished instead of "the remove button is broken"** — the `ReferenceError` is thrown synchronously inside the render of `AttachmentChips`, which is the entire body of `AttachmentDock`. In React, a throw during render propagates up to the nearest error boundary; there is no per-button boundary, so nothing inside the component tree is partially rendered — React discards the whole subtree and renders the boundary's fallback. Per the maintainer note, the DSH InputZone slot wrapper **is** that boundary, and its fallback for a slot entry is to render nothing, so the *entire dock entry* is unmounted rather than just the chip row's button. The attach button lives in a different slot (`input.left`), with its own boundary, so it is unaffected — exactly what the user reports. The error is only logged to the browser console by the boundary; the user sees no banner, so the symptom reads as "chips are gone", not "something crashed".

## 2. Why blaming the v0.2.11 diff is the wrong first conclusion

The diff *did* touch the same component, and the symptom appeared immediately after upgrading to v0.2.11, so it is a reasonable suspect — but "correlated with the release" ≠ "caused by the release". Three facts from the evidence pack argue against it:

1. The throwing expression is byte-identical in the pre-image and post-image of `feature.diff` (line 32 vs 33). The diff did not introduce `busy`.
2. The v0.2.11 additions (`imageItem`, `onClick`, `hover-card`, `data-image`) are all either guarded by `imageItem === undefined ? … : …` or use optional chaining; none of them reference an undeclared identifier. The added `event.target.closest('.remove')` is inside a click handler, not in the render path, so it cannot be the render-time crash.
3. The *trigger* is user behavior: the user pasted a screenshot **to try the new preview**. v0.2.11 gave users a reason to put an image occurrence into the dock while the composer was in the plain phase — the exact state that exercises the latent line. The feature changed the *data present*, not the *code that throws*.

**Correct bisection** — two equivalent, cheap ways to attribute the crash to the pre-existing line rather than the diff:

- **Rollback / re-add bisect.** Build v0.2.11 with the `feature.diff` hunk reverted (i.e. restore v0.2.10 `AttachmentChips` verbatim, keep everything else at v0.2.11). Paste a screenshot. If the dock still vanishes, the diff is exonerated and the bug predates it. Then, conversely, build v0.2.10 and paste an image while the composer is in plain phase — if it vanishes too, the bug is confirmed present in v0.2.10 and merely unexercised there.
- **Minimal render mount.** Mount `AttachmentChips` in isolation (any DOM test harness) with a single occurrence `{ source: SOURCE, ref: …, label: 'a.png' }` and `input.phase` unset (→ `'plain'`). It throws `ReferenceError: busy is not defined` on v0.2.10 code. The stack trace points at line 34, not at any line the diff added.

**Evidence that distinguishes the two hypotheses:**

| Signal | "New feature crashed the slot" | "Old latent bug first exercised now" |
|---|---|---|
| Console `ReferenceError` names | an identifier added by the diff (`imageItem`, `isImagePath`, `objectUrlOf`, `openImageViewer`) | `busy` — present in v0.2.10 |
| Stack trace line | a `+` line in `feature.diff` | line 34, a context (unchanged) line |
| Reverting the diff | fixes it | does not fix it |
| Reproducing on v0.2.10 with the same data | not possible | reproduces |
| Diff analysis of the additions | one of them has an unguarded free identifier / bad read | all additions guarded |

Here the trace names `busy`, the line is unchanged in the diff, and the additions are guarded — so it is the old latent bug.

## 3. The fix

**Primary fix** — remove the dangling reference. `busy` is the attach button's local upload state; the chip's remove button has no business reading it. The chip's disable condition should be the phase guard only:

```js
disabled: (props.input?.phase ?? 'plain') !== 'plain',
```

Alternative, if removing while an upload is in flight really must be blocked: the busy state belongs in a shared store (e.g. the same `records` map or a module-level pending-uploads set that `AttachmentChips` already reads via `useRevision()`), not a hook local to `AttachButton`. Either way, do not "fix" it by adding a module-level `let busy` — that just hides the scope mistake.

**Two hardening patterns the v0.2.11 diff should also get** (and why they are cheap insurance in slot components):

1. **`record?.items ?? []`-style defensive reads.** The v0.2.11 code reads `record?.items.find(item => isImagePath(item.path))` (`feature.diff:10`). `record` is optional-chained, but `record.items` is not — if a record exists but has no `items` (e.g. an older record written before the `items` field existed, or a record from a different source), `.find` on `undefined` throws `TypeError`. Writing `(record?.items ?? []).find(…)` costs nothing and removes a second render-time crash path from the same slot component. In a slot component the cost of *any* throw is not "one widget is off" but "the whole slot entry disappears silently" (see §1), so the asymmetry favors defensive reads at every property hop on data you do not own.
2. **Optional-chained `event.target.closest?.()`.** The new click handler does `event.target.closest('.remove')`. `event.target` can be a text node or an SVG element in some browsers' event paths (and in synthetic/test events it can be a bare object), where `closest` is not a function. `event.target.closest?.('.remove')` is one extra `?.` and turns a possible `TypeError` in a click handler into a harmless `undefined`. This one is *not* a render-path crash, so it would not unmount the slot — but it would break the click-to-view feature for the user with a console-only error, which is the same class of invisible failure.

Both patterns are cheap because: the value is already optional-chained one level up, the fallback is the natural empty value, and the failure they prevent is a *silent* one. Slot components have no partial-failure mode — one throw removes the whole entry — so the usual "let it throw and fix it" calculus does not apply.

## 4. The regression that would have caught this before release

The empty-dock smoke is useless here: `AttachmentChips` returns `null` on line 23 before reaching line 34. The regression must mount with **an occurrence present and the composer in the plain phase** — the exact state the `||` short-circuit needs to evaluate `busy`.

```js
// test/attachment-chips.render.test.tsx (illustrative)
import { renderToStaticMarkup } from 'react-dom/server'; // or a DOM mount + error-boundary spy
import { AttachmentChips } from '../lib/client.js';

const capture = vi.fn();
class Spy extends React.Component {
  componentDidCatch(error) { capture(error); return null; }
  render() { return this.props.children; }
}

it('renders a chip with an occurrence present and phase plain, without an error-boundary capture', () => {
  const occurrences = [{ source: SOURCE, ref: 'ref-1', label: 'shot.png', occurrenceId: 'occ-1' }];
  records.set('ref-1', { status: 'ready', label: 'shot.png', items: [] });
  const html = renderToStaticMarkup(
    h(Spy, null, h(AttachmentChips, { input: { occurrences }, remove() {} }, 'dock')));
  expect(capture).not.toHaveBeenCalled();
  expect(html).toMatch(/class="chip"/);
  expect(html).toMatch(/class="remove"/);
});

it('renders nothing for the empty dock (no occurrences) — control', () => {
  const html = renderToStaticMarkup(h(AttachmentChips, { input: { occurrences: [] }, remove() {} }, 'dock'));
  expect(html).toBe('');
});
```

Key properties that make it a real regression and not a tautology:

- **Data present**: at least one occurrence with `source === SOURCE`, so the early return is bypassed.
- **Phase plain**: `input.phase` omitted or `'plain'`, so the left operand of `||` is `false` and the right operand is evaluated. (A variant with `phase: 'sending'` would *pass* on the buggy code — that is the short-circuit, and asserting it as a second case documents the latency.)
- **Asserts no boundary capture**: with the bug, `renderToStaticMarkup` / a DOM mount with a spy boundary throws / captures; the test must assert the *absence* of a capture, not just that the call did not throw, so that a real slot boundary in the tree is also covered.
- **Asserts the chip element exists**: guards against a future "fix" that silences the throw by returning `null` early.
- **Run on the built `lib/client.js`**, not only on source, since this is a lib-only plugin and the shipped artifact is what runs.

## 5. Release-process lesson

`node --check lib/client.js` is a **syntax** check. A free identifier is *valid syntax* — `busy` is a perfectly well-formed `IdentifierReference`; only at runtime does the engine try to resolve it against the scope chain and the global object and fail. So `node --check` passes on this file both before and after the fix. It would also pass on a typo'd property access, a missing import used only in a rarely-taken branch, or a bare `undefined.foo` three levels deep — anything that is grammatically an expression.

Compounding factors specific to this plugin:

- **Lib-only, no TypeScript**: there is no `tsc` to flag `Cannot find name 'busy'` (TS2304). A TS source with `noImplicitAny` would have caught this at compile time even without a test. A plain `.js` lib has no such gate, so the only static gate that *could* have caught it is a linter with `no-undef` (ESLint `no-undef` with `browser`/`react` globals) — which was evidently not run.
- **Render-time-only failure with data present**: the module imports fine, the plugin registers its slots fine, the composer mounts fine with the dock empty. Every "does it load" check passes. The failure needs (a) a React render, (b) at least one occurrence, (c) plain phase — three conditions that no load/syntax check supplies.
- **Slot boundary hides the failure**: even a manual smoke that *did* paste an image would show only "chip gone", with no banner. A human smoke that did not know to open the console could have missed it too.

**Minimum viable pre-ship check for slot-rendering lib-only plugins** (ordered by cost, all three together are a few seconds):

1. **Lint `lib/` with `no-undef`** (and `no-unused-vars` to catch the inverse: a declared-but-unread `busy` in `AttachButton`-style scope errors). This is the only static gate that catches free identifiers in plain JS, and it would have caught *this* bug directly: `busy` is referenced but never declared in scope.
2. **A data-present render smoke per slot component**: for every component registered into a slot, mount it in a DOM harness with realistic non-empty props (≥1 occurrence / item / record) and the default phase, wrapped in an error-boundary spy; fail the build if the spy is called. The empty-state render is not a smoke — it proves nothing about the data path.
3. **A one-line manual console check on the staged build**: open the composer, add an attachment, and assert the chip is visible *and* the console is clean. Because slot errors are console-only, "the UI looks fine" is not evidence; the console must be part of the smoke.

The general rule: for a component whose failure mode is "silently unmount", the release gate has to exercise the component **with data** and **observe the error boundary**, not just parse the file.
