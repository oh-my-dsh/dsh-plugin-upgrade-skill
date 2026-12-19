# Mermaid lazy-load rollout

## 1. A successful entry request still left the module graph incomplete

The split-build capture shows an 8.1 kB entry returning 200 and two hashed siblings returning 404. The build emitted 97 siblings, but the shipped lib contained only the entry from that graph. A relative module specifier resolves against the URL of the importing module. For this entry, the browser therefore requests the sibling under /dsh-attach-input/resources/. When a required dependency fails to load, evaluation or the diagram-specific import rejects, and the plugin displays the code fence.

Keep the plugin-to-renderer import lazy. Build the renderer as a separate single-entry browser ESM bundle with its internal dynamic imports inlined (for example, Rollup output.inlineDynamicImports). Include Mermaid and its diagram implementations in that output and ship the result in lib. This preserves on-demand loading of the 7.2 MB renderer and removes the need to serve 97 matching hashed assets.

## 2. A string prefix rejected the same Windows drive

In chunk-route.ts the first check compares a lexically joined candidate with LIB_DIR. The second checks the result of normalize(realpathSync(abs)) against the original LIB_DIR + sep. fileURLToPath converts the module URL to a native path. normalize tidies separators and dot segments, preserving drive-letter spelling. Neither operation resolves filesystem links. realpathSync consults the filesystem, resolves links and returns a resolved path whose spelling can differ from the module URL.

On production the URL-derived root begins with uppercase E:\dsh and the resolved file begins with lowercase e:\dsh, as printed in ci-note.md. JavaScript startsWith compares characters case-sensitively even on a case-insensitive filesystem. Given the logged root, the joined candidate can pass the first check and the existing file fails the second, before readFile. Windows does not guarantee that realpath always produces a lowercase drive. Matching spellings on the C: laptop explain why a Windows run could pass. Linux returns slash-separated absolute paths with no drive letters, and the two root spellings matched in CI.

The excerpt also derives a directory URL ending in a slash. normalize can preserve a trailing separator, in which case appending sep asks for a doubled separator and the first check can fail too. The production note prints a root without that separator and explicitly shows the drive-case mismatch. A containment predicate should handle both forms.

## 3. Compare the path between canonical endpoints

Use the platform-native node:path functions. Resolve the library root with realpathSync once, perform a lexical containment check on the decoded candidate before looking it up, then resolve the file with realpathSync and repeat the check before reading it. For a file-only endpoint, both checks can use this predicate.

```js
function isChild(root, candidate) {
  const rel = path.relative(root, candidate)
  return rel !== '' && rel !== '..' &&
    !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}
```

path.relative uses native component and drive semantics, including Windows drive-letter case handling, without folding case on POSIX. The tests reject a parent, a path through a parent, and a result on another volume. Computing the final relation on resolved paths also rejects a link that leads outside lib. Serve the accepted file on the registered GET prefix with a JavaScript module MIME type, such as the excerpt's application/javascript; charset=utf-8. An HTML fallback with status 200 still fails browser module MIME checking.

## 4. Give the modal ownership of modified wheel input

A wheel event targeting a descendant of the pane can reach both the pane's listener and the modal listener. In particular, an ancestor capture listener runs before a descendant's target or bubble listener. If the modal registers another listener on the same global target in the same phase, the earlier registered pane listener can run first there too. preventDefault suppresses a browser default action, and a later stopPropagation cannot undo a font-size change already applied. The evidence pack contains no listener source to distinguish these registrations.

Have the pane's Ctrl+wheel handler check modal ownership before it changes font size or consumes the event. While the fullscreen diagram owns the gesture, the pane returns and the modal alone handles zoom. Its wheel listener can use passive: false and preventDefault when it handles the gesture to suppress browser zoom. Release ownership on close or unmount so pane zoom resumes. This rule works regardless of listener registration order.

## 5. Release checks

- **Packaged module graph.** Build and pack the release, install that artifact in a test host, then open a document without a Mermaid fence and assert there is no renderer fetch. Open fences for multiple diagram families, including pie. Assert the renderer loads with status 200 and a JavaScript MIME type, diagrams become SVG, and no dependency requests fail. Inspect the emitted renderer graph for residual external sibling imports. Testing the packed artifact prevents an unshipped file in the build directory from masking the failure.
- **Native path and route behavior.** Run real GET tests on Linux and Windows. Add a deterministic Windows path test exercising an uppercase E: root against a lowercase e: child, including a trailing separator variant. Assert the file is accepted, and that a different drive, a same-prefix neighboring directory, traversal outside the root and a link or junction to an outside file are rejected. Check missing resources produce 404 and a valid module can actually be imported by a browser.
- **Wheel ownership.** Mount the real pane listeners before opening the modal. Send one Ctrl+wheel to the diagram and record both diagram scale and pane font size. Assert exactly one diagram zoom and zero pane changes. Close the modal and send the same gesture to the pane, asserting one font-size change. Repeat across reopen and close to catch stale ownership or duplicate listeners.

This diagnosis used the four evidence files listed by the fixture README. The release checks are proposed coverage. No skill was used, and the fixture was read only.
