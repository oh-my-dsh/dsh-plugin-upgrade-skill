# S19 incident report

## Why v0.3.7 advertised itself

At the time of the badge, the latest mirror tag was v0.3.7. The shipped client evaluated `compareSemver(latestTag, PLUGIN_VERSION) > 0` with **0.3.6** as its own version. The tsdown build takes that value from package.json and inlines it in lib/client.js. Reloading that bundle runs the same comparison. The client does not consult the installed manifest for its version at runtime.

The release log records a successful build at 16:22, a manifest bump at 16:23, then a commit and tag at 16:24 that included the previous build. All three mirrors faithfully distributed that commit. Matching tag SHAs prove agreement on the Git object, while the emitted literal in client-bundle-excerpt.js establishes what the browser compared. The v0.3.8 manifest and second tag in the evidence pack are from later in the session.

## Why the v0.3.8 toggle worked while SVG requests failed

The browser re-fetched and executed the updated lib/client.js on refresh, as demonstrated by the new toggle. The host imports lib/index.js and registers the asset route at startup. Updating the linked files changes what the next host process will load. The running handler retains its original extension map in memory.

In asset-route-probe.txt the same endpoint serves PNG with 200 and image/png, then rejects SVG with 404 and “unsupported image type”. That response identifies a live handler rejecting an extension. The shipped handler's map in lib-index-excerpt.js includes SVG with image/svg+xml, and the host had been running since before that change. This isolates the stale code to the running host. Restart the host against the updated installation to register the new handler, then repeat the same SVG and PNG probes, expecting 200 with the corresponding MIME types. This is a proposed verification, not a recorded restart. Client-only updates can take effect on browser reload. A change to a boot-registered route also requires the host to load it.

## Where the SVG text changed

In session-log-excerpt.txt the file and the typed read result were clean. In the persisted, model-visible read-result text, line 232 starts with the circle from source line 232, breaks at “stro”, and continues with part of the arc on source line 247. The intervening lines disappear. The resulting attribute fragment “stro0” produces an XML parse error. The source passes an independent XML load and a later read returns clean text.

The discrepancy localizes corruption to upstream assembly of the read-result text persisted in the session. The exact implementation defect behind the splice is undetermined. The preview consumed the damaged copy. Editing the valid SVG would alter the user's artwork and leave the recorded result damaged. Treat each session payload as untrusted, including payloads from reads that appeared to succeed.

## Preview source order and failure behavior

1. Request the traced file through the host asset route and render the returned disk bytes as an image. Require a successful response and image load. This preserves the file's exact contents and bypasses session-text assembly.
2. If the route or image load fails, parse the session text using `new DOMParser().parseFromString(text, "image/svg+xml")`. Reject a parsererror document or a root other than svg in the SVG namespace. For valid SVG, try an image backed by an image/svg+xml Blob. This avoids feeding the renderer a known splice and also supports a session whose original file is unavailable.
3. If the image element cannot display a validated SVG, try it as an isolated SVG document in an iframe with an empty sandbox attribute. Omit allow-scripts and allow-same-origin. The sandbox blocks scripts and declarative SMIL animation can still run. XML well-formedness alone supplies no permission to run active content. Restrict external resource loads. Never pass rejected session text to the iframe.
4. If no valid source remains or the final rendering attempt fails, show a visible error with the available cause, such as “Asset route rejected SVG. Saved preview text is invalid XML.” Preserve access to the trace and offer retry for a fresh read.

## Reproducing the evidence and release gates

Work from a read-only copy of the session's concatenated-Zstandard generation stream. Starting at compressed offset zero, use a Zstandard decompressor that reports frame completion and unused compressed input. Feed bytes until the frame ends, retain its entire decompressed output, and start a fresh decoder at the first unused byte. Continue through all frames to EOF, checking for truncation or decoding errors and recording offsets. Concatenate the decoded bytes in original order before decoding text or parsing records, since a UTF-8 character or record can cross a frame boundary. Locate the read call by path and call ID, extract the associated model-visible result text with the generation format's parser, and preserve its original line endings and escaping at each layer. Compare the extracted text after record unescaping with an independent disk read and the subsequent clean read. Record the splice and XML verdicts alongside the frame and record identifiers. The fixture supplies the decoded excerpt, so the raw stream was not independently decoded here.

- Bump package.json to the target version and update release refs before building. Run checks, rebuild the distributable, and inspect the final staged lib/client.js. Grep for PLUGIN_VERSION and assert its exact assigned literal equals both the manifest version and the intended tag without its v prefix. A match elsewhere in the bundle cannot satisfy this check.
- Commit the verified manifest and generated artifacts together, tag that commit, push the branch and tag, then verify the intended tag SHA on origin, public, and omdsh. Confirm the same-version self-check produces no badge.
- Include a host restart and MIME probes when a release changes boot-registered handlers.
- File an upstream result-text assembly bug with the exact stored splice, independent XML verdicts, clean typed result and clean re-read. Keep preview validation as containment. A speculative text rewrite cannot reconstruct the missing lines.

**Scope.** Analysis used the supplied fixture only. No skills used, fixture edits, installations, migrations, external reports, or release actions. No task-scope deviations.
