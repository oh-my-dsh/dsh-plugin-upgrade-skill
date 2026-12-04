# Provider-list plugin compatibility with DSH 0.1.2-alpha.2

**Migration required.** The only direct hit is category 3. The host plugin requires the removed service `apiProxy`. On a standard alpha.2 host its entry can remain pending before `apply` runs, so its provider-list effect never starts. The six negative results say only that this static review found no corresponding usage in the supplied files. They cannot establish compatibility, even if every category were negative.

## Source and corridor

Reviewed every line in the five-file static copy, including the README, both JavaScript files, package metadata and composition. The package is `@demo/dsh-minimal-llm@0.1.0` (private ESM). Its entry is `index.js`, its only declared dependency is `@deepseek-ai/dsh-host-apiproxy@0.0.1-rc.1`, and it declares no peers, engines, build scripts or client entry (package.json:2–18). Neither JS file imports a package. The required service enters via injection. No lockfile or deployed host identity was supplied. The dependency's package version and the plugin's own release number do not identify the running host.

Using the rc.2 API style documented at index.js:2 and confirmed by lines 3 and 9, the applicable card corridor is `dsh-v0.1.1-rc.2 → dsh-v0.1.2-alpha.1 → dsh-v0.1.2-alpha.2` (supplied skill, references/README.md, rows 2–3). A deployed starting version would need independent verification.

| # | Touchpoint | Finding and source evidence |
|---|---|---|
| 1 | Source patch / monkey patch | No hit. package.json:9–14 exposes a Cordis bundle patch. cordis.patch.yml:1–3 only inserts the plugin by ID and package name. No host source target or replacement exists (API-08). |
| 2 | Internal or persisted events | No hit. index.js:7 registers a lifecycle effect. Neither JS file subscribes to, emits, persists or reloads a session event. src/session-notes.js:2–10 normalizes a string and slices arrays. Its filename carries no session dependency. |
| 3 | Internal services / Remote | **Hit.** index.js:3 requires `apiProxy`, and index.js:9 executes `ctx.apiProxy.llm.providers()` in that effect. package.json:16–18 pins the legacy service package. This is a host-side Cordis entry as shown by the bundle insert and absence of a client entry. **DSH-0.1.2-A1-01** applies. |
| 4 | Host filesystem | No hit. index.js:5–15 queries a service and logs output. src/session-notes.js:2–10 operates on arguments in memory. No filesystem import, host path, read or write appears. |
| 5 | UI, command or tool registration | No hit. The only registration in index.js:5–15 is the effect. package.json:6–15 exposes the host entry and patch. No client module, slot, command or tool is registered. |
| 6 | Custom HTTP, WS, RPC, DOM or CSS channel | No hit. index.js:9 consumes an injected service. Neither JS file creates a transport, defines a route, opens a socket, or manipulates the browser. |
| 7 | Subprocess or output parsing | No hit. index.js:6,10,12 writes local diagnostics with `console.error`. The code never launches a child or reads, parses or depends on another process's stdout, stderr or exit status. |

## Required change

DSH-0.1.2-A1-01 removes the old service and its package at alpha.1. Alpha.2 retains that removal. For this host entry, inject the owning `llm` service, use `ctx.llm.listProviders()` for the live provider list, and remove the obsolete dependency. Confirm the intended output against the original behavior, especially whether configurable-only providers were expected. Verify service ownership, declaration dependencies and runtime provision in the exact target. The supplied API-01 ledger gives the direct host pattern. The client split into `llm/listProviders` and `llm/listConfigurableProviders` concerns the browser projection. Injecting `remote` here would leave this host entry waiting for a client-only service. DSH-0.1.2-A2-02 governs RemoteResult/RemoteError handling if a client Remote consumer exists. The local catch/log at index.js:11–12 supplies no evidence for that additional migration.

## Required verification after migration

Static scans can miss computed service access, transitive dependencies and profile-specific configuration. The version cards cover known changes and do not exhaust the target API. Dependency resolution, activation and behavior each require independent evidence.

1. Inspect target imports, package declarations, resolved graph and lockfile for stale APIProxy packages or mixed cohorts. Confirm that the bundle patch resolves exactly once to the expected package and the profile provides the target LLM service.
2. Run the build, typecheck and applicable tests against the exact alpha.2 declarations. This snapshot has no scripts. In the real project use its build/test harness or an appropriate JS typechecking consumer harness. Record baseline failures in the original dependency state for comparison.
3. Cold-start the migrated plugin in an isolated real alpha.2 profile. Verify the resolved composition, active entry, invocation of apply and satisfied injection. A listed row or host startup alone cannot show that the effect ran.
4. Exercise the actual provider query using a known configured provider. Assert the returned list contains the expected entry and the effect completes successfully. Check the empty-list and failure paths too. The catch logs failures without rethrowing, so a clean host exit alone can hide a regression.

Only the read-only inventory and card review were performed. Build/typecheck, installation, runtime mount and smoke results remain unverified. No baseline was executed. No fixture changes require rollback.
