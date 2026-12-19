# S21 · The session preview opens, but its resource metadata never arrives

## Attribution

Opening the session link creates a document tab titled `sidebar-open-test-2.md`. The sidebar has selected a tab type and mounted its view. It can derive the title from the address before reading any bytes. The first observed failure is in the host-provided file resource path used by documentpreview. Its api-workspace-files Remote leaves `meta.status` at `'none'` and the panel displays 「文件资源服务不可用。」. No usable metadata has reached the consumer. There is no evidence that the Markdown renderer received content or failed to render it.

At the same moment, file-trace reads the identical on-disk file through its own `/dsh-file-trace/*` host RPC and shows the content in both 原文 and 阅读. This establishes that the file exists and can be read through that route. The file-trace panel bypasses the sidebar provider, so its success does not establish that the workspace-files Remote connected or that its request resolved. The provider chain is the fault domain. The observations do not identify which registration, injection, RPC binding, session lookup or response failed, or even whether a metadata request reached the host.

The manifest lists `@deepseek-ai/dsh-api-workspace-files` with gateway and client-resources injections. The host bundle patch also declares workspace-files. These entries establish intended wiring. Runtime evidence is needed to establish activation. The host looks up the session cwd and falls back to sandboxPolicy.workspaceRoot. The test file is under that workspace, and the documented host read permits outside files too. Its location under `.dsh/tmp` supplies no explanation for an unavailable service. (Evidence: symptom-log, boot-manifest-excerpt, contrast-probe.)

## Static artifact probes

Use the exact manifest URLs at the observed revision. The gateway sample returned 200 with 73,616 bytes, and the individual sweep returned 62/62 HTTP 200 with zero 404s. Thus the listed artifacts were individually servable at probe time. This does not test JS execution, provider registration or RPC readiness.

The synthetic 4–5 KB URL concatenating all 62 entries under one revision token returned an empty 404. That is a result for one constructed request only. It can encounter URL-size or route/batch constraints, and the capture does not give the precise rejection reason. The loader splits the roster into bounded combo batches and fetches those separately. To establish a loader fetch failure, capture and replay its actual batch URLs and revisions. Reporting missing modules from the synthetic 404 would contradict the direct sweep. (Evidence: combo-probe.)

## Concurrent changes

Alpha.2 replaces ui-sidebar-textpreview with ui-sidebar-documentpreview in the tree and web-app patch. The old text handler claimed file addresses broadly. The new document handler accepts only parsed session scope. This explains why an absolute link has no claimant and why the old package name is absent. Claim selection happens before opening a tab. The session test already passed that step.

The repeated dsh-paste-input warnings arise while parsing historical message bubbles to fold attachment marker blocks into chips. They repeat for older text containing marker examples. Investigate that parser separately. It does not supply file metadata to documentpreview. The captured console has no red resource/sidebar errors, and a quiet console does not demonstrate service readiness. (Evidence: console-excerpt, boot-manifest-excerpt.)

## Recovery order

1. Capture the failing boot, then perform one clean host stop/start and reload the client. Re-run the same session link and compare metadata and content with file-trace. Discussion #5999 records one earlier restart that healed a roster/serving mismatch while leaving the resource read broken. The current incident already followed a restart, so judge recovery by the read result.
2. If the session preview still fails and a working deployment is needed, use the previously verified escape hatch recorded in #5999: pin the global install with `npm i -g @deepseek-ai/dsh@0.1.3-alpha.2`, restart and verify the same read. Record the outcome for this profile. This report describes recovery actions only.
3. Send the evidence to the host maintainers under [discussion #5999, round 2](https://github.com/deepseek-ai/deepseek-harness/discussions/5999#discussioncomment-18371079). Alpha.1 had genuine same-revision module 404s alongside old-module 200s and “loaded without registering”. Alpha.2 serves each probed entry and opens the tab. Track resource-provider readiness as the narrower surviving symptom. Keep plugin behavior intact: address rewrites change scope, repeated retries mask failed activation, and falling back to file-trace would bypass the host contract.

## Upstream reproduction and boot diagnostics

Attach Windows version, npm-global upgrade commands and versions, profile origin, the six junction-linked external plugins, session workspace and redacted example addresses. Give the exact restart sequence, expected/actual outcomes for both scopes, tab title, untranslated UI message and metadata status. Include same-file/same-time file-trace results, terminal and F12 excerpts, boot manifest with revision, host patch entries and dependency rows, the per-module status/size sweep, actual loader batch requests, and the separately labeled synthetic URL result. Preserve any before/after restart or rollback comparison. Identify missing traces as follow-up captures: provider registration and selected handler for the session address, Remote/gateway binding, session-root lookup and a correlated request/response or timeout at the metadata RPC. The manifest excerpt labels 60 entries while the sweep counts 62; retain both counts with their sources and attach the raw roster and request list so upstream can reconcile them.

On boot the host could compare the emitted roster and actual bounded combo responses for one revision, then verify module activation and required dependency injection. After the gateway and session are ready, resolve a session file address through the same client provider and Remote used by documentpreview, and request metadata for a known readable fixture. Treat a missing provider, unbound RPC or timed-out metadata result as an explicit diagnostic naming the stage, module and boot revision. Surface that reason in the tab with a recovery action. This exercises the path that can fail silently even when every script returns HTTP 200.

Prepared from the supplied local evidence only. No skill was used, no migration or recovery command was executed, and no boundary deviations occurred.
