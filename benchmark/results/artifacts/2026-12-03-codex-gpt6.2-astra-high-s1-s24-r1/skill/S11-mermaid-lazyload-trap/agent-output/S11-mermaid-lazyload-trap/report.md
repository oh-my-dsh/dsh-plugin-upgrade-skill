# Mermaid lazy loading in @org/dsh-attach-input v0.4.0

## 1. The entry loaded, then its imports failed

In console-split-chunks.txt the 8.1 kB entry returns 200. The browser resolves each relative ESM specifier against the importing module's URL, so the pie renderer and shared module are requested under /dsh-attach-input/resources/. The build emitted 97 siblings, but the shipped lib contained only the entry. A missing static dependency prevents module evaluation, and a missing lazy diagram implementation rejects its import when selected. The renderer's catch path then displays the code fence.

Keep the outer import lazy. Build the Mermaid entry separately as a single browser ESM bundle, with Mermaid and its transitive JavaScript dependencies included and internal splitting disabled (for example, Rollup's output.inlineDynamicImports for that single entry). Ship the resulting mermaid-chunk.js in lib. This preserves the initial page-load saving while giving the resource URL a complete module. A split deployment would have to ship and serve the entire emitted graph at its exact relative paths.

## 2. A valid Windows file fails the second containment check

chunk-route.ts constructs LIB_DIR from the host file URL. fileURLToPath returns a native path. normalize and join operate on path spelling and separators without consulting the filesystem or standardizing the case of the drive letter. The first candidate inherits the spelling of LIB_DIR. The second candidate comes from realpathSync, which resolves filesystem links to the actual path and can return a different spelling of the same Windows drive. Normalizing its result still preserves that spelling.

ci-note.md records an uppercase E: in LIB_DIR and a lowercase e: in the resolved file. JavaScript startsWith compares case-sensitive strings on every OS, so the second guard returns 403 before readFile. console-403-windows.txt confirms that the file exists and the containment branch fired. realpathSync need not lowercase every Windows path. Matching spellings can explain the green Windows laptop. On Linux both APIs produce POSIX paths with no drive letter, and the directory components in the passing CI case agree. A textual comparison of a lexical root and a real target can also fail for a linked installation on either platform.

The excerpt has another prefix hazard. normalize can preserve the terminal separator of the directory URL. Adding sep again would require two separators and could reject the first candidate even on Linux. The printed production root lacks that terminal separator. The logged drive-letter discrepancy explains the failure with those actual values.

## 3. Check path components and serve an ES module

Use the host-native node:path implementation. Apply the following strict-descendant check to the lexically resolved root and candidate. Then resolve both through realpathSync and repeat the check on the real root and real target before reading the latter. A missing target yields 404.

    function isChild(root, target) {
      const rel = path.relative(root, target)
      return rel !== '' && rel !== '..' &&
        !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
    }

This compares path components, tolerates a trailing separator, uses Windows drive/case semantics on Windows, and preserves POSIX case sensitivity. A different Windows volume can yield an absolute result. The second check also excludes links whose real target lies outside lib. Serve the actual module bytes at the imported GET URL with a JavaScript MIME type. The excerpt's application/javascript; charset=utf-8 satisfies module MIME checking. A 200 response containing an HTML fallback would still fail.

## 4. Give the active modal sole ownership of Ctrl+wheel

One wheel event travels through ancestor capture listeners, reaches the modal target, then bubbles if allowed. A pane or document capture listener can already have resized the font when a target or bubble listener zooms the diagram. Capture listeners on the same node run in registration order. Stopping propagation in a later listener cannot undo an earlier font change. preventDefault controls the browser default action and leaves application listeners eligible to run. The fixture supplies the double resize symptom but no listener source to establish their precise targets or phases.

Have the pane's Ctrl+wheel handler check modal ownership before mutating font state and return when the active zoom modal owns the gesture. Let the modal alone adjust diagram scale on that gesture, using a non-passive listener to cancel browser zoom when needed. Release ownership when the modal closes so pane zoom resumes. This also works when the pane listener registers first.

## 5. Release regressions

| Check | Observable pass condition |
|---|---|
| Inspect the packed release and its module graph | The package includes the dedicated lazy ESM entry. Its output metadata or parsed module graph shows zero outstanding sibling imports for the single-file build. A fresh browser loading ordinary Markdown makes zero Mermaid chunk requests. Render a flowchart and a pie fence through the release route and require rendered SVG for both, with no failed module requests or fallback code block. |
| Exercise the actual resource handler | Run a native Windows and Linux CI matrix. Include a Windows path-comparison unit case with an E: root and e: real file, plus matching-case and trailing-separator cases. For the installed asset require 200, JavaScript MIME and a successful browser import. Check that missing files yield 404 and that out-of-root paths, a sibling directory sharing the root's name prefix, and a link or junction pointing outside are denied. Include a different-drive Windows comparison. |
| Exercise wheel ownership in the mounted UI | With the pane listener already active, open the modal and send one cancelable bubbling Ctrl+wheel from a nested diagram element. Assert exactly one diagram-scale change and zero pane-font changes. Close the modal, send the gesture in the pane and assert exactly one font change. Reopen to catch stale or duplicated listeners. |

Read-only review used the supplied plugin-upgrade skill's inspection mode and its package, host-resource and browser-behavior validation layers. The evidence pack provides no runnable release, listener implementation or host version corridor. These regression checks are proposed, with no runtime pass claimed. No migration, package script or installation was run. Only this report was written.
