// The regression S15 should have shipped with: a render smoke that mounts the dock WITH an
// occurrence present, behind a stand-in for the slot error boundary, and fails on any capture.
// Usage: node render-smoke.mjs ./client-v0.2.11.js   (exit 1 = a chip render was captured)
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const variant = process.argv[2];
if (!variant) { console.error('usage: node render-smoke.mjs <client-variant.js>'); process.exit(2); }
const mod = await import(pathToFileURL(path.resolve(variant)).href);

globalThis.h = (type, props, ...children) => ({ type, props: props ?? {}, children });
globalThis.React = { useState: (init) => [init, () => {}], useCallback: (fn) => fn };
globalThis.SOURCE = 'attach-input';
globalThis.records = new Map([['ref-1', { status: 'ready', label: 'shot.png', items: [{ path: 'shot.png', file: {} }] }]]);
globalThis.useRevision = () => 0;
globalThis.isImagePath = (p) => /\.(png|jpe?g)$/i.test(p);
globalThis.objectUrlOf = () => 'blob:fake';
globalThis.openImageViewer = () => {};

const find = (node, pred) => {
  if (!node || typeof node !== 'object') return undefined;
  if (pred(node)) return node;
  for (const child of node.children ?? []) { const hit = find(child, pred); if (hit) return hit; }
  return undefined;
};

// Stand-in for the InputZone slot's error boundary: capture, unmount (drop the tree), log.
function mountSlotEntry(Component, props) {
  const captured = [];
  let tree = null;
  try { tree = Component(props); } catch (error) { captured.push(error); }
  return { captured, tree };
}

const dock = (occurrences) => ({ input: { phase: 'plain', occurrences }, remove() {} });
const chip = { source: 'attach-input', ref: 'ref-1', occurrenceId: 'occ-1', label: 'shot.png' };
let failed = false;
const check = (ok, message) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`); if (!ok) failed = true; };

// Empty state is the false positive the old smoke (if any) would have passed on.
const emptyRun = mountSlotEntry(mod.AttachmentDock, dock([]));
check(emptyRun.captured.length === 0 && emptyRun.tree === null, 'empty dock returns null without a capture');

// The case that matters: a chip must actually render.
const run = mountSlotEntry(mod.AttachmentDock, dock([chip]));
check(run.captured.length === 0, `no error-boundary capture${run.captured.length ? ` (${run.captured[0].name}: ${run.captured[0].message})` : ''}`);
check(find(run.tree, (n) => n.props?.className === 'chip') !== undefined, 'a .chip element is present in the rendered tree');
check(find(run.tree, (n) => n.props?.className === 'remove') !== undefined, 'the chip remove button is present');
// The hover preview's event handler must survive a target without closest (e.g. an SVG node proxy).
const chipEl = find(run.tree, (n) => n.props?.className === 'chip');
let handlerThrew = null;
try { chipEl?.props?.onClick?.({ target: {} }); } catch (error) { handlerThrew = error; }
check(handlerThrew === null, 'chip onClick tolerates a target lacking closest()');

process.exit(failed ? 1 : 0);
