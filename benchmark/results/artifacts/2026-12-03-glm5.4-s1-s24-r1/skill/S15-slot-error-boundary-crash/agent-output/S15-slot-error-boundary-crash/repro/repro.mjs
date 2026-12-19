// Reproduction matrix for S15. Run: node repro.mjs  (no dependencies, no network).
// Loads the four component variants and mounts AttachmentChips with the globals a
// lib-only Web Client plugin receives from the host runtime, stubbed on globalThis.
import * as v210 from './client-v0.2.10.js';
import * as v211 from './client-v0.2.11.js';
import * as base from './client-v0.2.10-diffbase.js';
import * as fixed from './client-fixed.js';

globalThis.h = (type, props, ...children) => ({ type, props: props ?? {}, children });
globalThis.React = { useState: (init) => [init, () => {}], useCallback: (fn) => fn };
globalThis.SOURCE = 'attach-input';
globalThis.records = new Map([['ref-1', { status: 'ready', label: 'shot.png', items: [{ path: 'shot.png', file: {} }] }]]);
globalThis.useRevision = () => 0;
globalThis.isImagePath = (p) => /\.(png|jpe?g)$/i.test(p);
globalThis.objectUrlOf = () => 'blob:fake';
globalThis.openImageViewer = () => {};

const ONE_OCCURRENCE = [{ source: 'attach-input', ref: 'ref-1', occurrenceId: 'occ-1', label: 'shot.png' }];

// Browsers expose window.status (""), so a bare `status` resolves there instead of throwing;
// Node has no such global. Both environments are simulated.
function mount(label, Component, props, { browser = false } = {}) {
  if (browser) globalThis.status = ''; else delete globalThis.status;
  try {
    const tree = Component(props, 'dock');
    return `${label.padEnd(58)} -> ${tree === null ? 'returns null (no chips)' : `renders ${tree.children.length} chip(s)`}`;
  } catch (error) {
    const frame = (error.stack.split('\n')[1] || '').trim().replace(/^at .*\((.*)\)$/, '$1');
    return `${label.padEnd(58)} -> THROWS ${error.name}: ${error.message}   [${frame}]`;
  }
}

const empty = { input: { phase: 'plain', occurrences: [] } };
const chip = (phase) => ({ input: { phase, occurrences: ONE_OCCURRENCE }, remove() {} });

console.log('== A. v0.2.10 as shipped (fixture excerpt, has `|| busy`) ==');
console.log(mount('empty dock', v210.AttachmentChips, empty));
console.log(mount('1 chip, phase plain', v210.AttachmentChips, chip('plain')));
console.log(mount('1 chip, phase sending (locked)', v210.AttachmentChips, chip('sending')));
console.log(mount('1 chip, phase plain, browser globals', v210.AttachmentChips, chip('plain'), { browser: true }));
console.log(mount('AttachmentDock wrapper, 1 chip, plain', v210.AttachmentDock, chip('plain')));
console.log('');
console.log('== B. v0.2.10 per the diff BASE line (no `|| busy`) ==');
console.log(mount('empty dock', base.AttachmentChips, empty));
console.log(mount('1 chip, phase plain', base.AttachmentChips, chip('plain')));
console.log(mount('1 chip, phase sending (locked)', base.AttachmentChips, chip('sending')));
console.log('');
console.log('== C. v0.2.11 (feature.diff applied) ==');
console.log(mount('empty dock', v211.AttachmentChips, empty));
console.log(mount('1 chip, phase plain', v211.AttachmentChips, chip('plain')));
console.log(mount('1 chip, phase sending (locked)', v211.AttachmentChips, chip('sending')));
console.log(mount('1 chip, phase plain, browser globals', v211.AttachmentChips, chip('plain'), { browser: true }));
console.log(mount('AttachmentDock wrapper, 1 chip, plain, browser', v211.AttachmentDock, chip('plain'), { browser: true }));
console.log('');
console.log('== D. fixed (imageItem scoped in map, `record?.items ?? []`, no dangling busy) ==');
console.log(mount('empty dock', fixed.AttachmentChips, empty));
console.log(mount('1 chip, phase plain', fixed.AttachmentChips, chip('plain')));
console.log(mount('1 chip, phase sending (locked)', fixed.AttachmentChips, chip('sending')));
console.log(mount('1 chip, phase plain, browser globals', fixed.AttachmentChips, chip('plain'), { browser: true }));
