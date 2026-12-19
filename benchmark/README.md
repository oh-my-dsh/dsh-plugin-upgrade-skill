# dsh plugin upgrade tasks (benchmark v2.4 · Harbor format)

The 65 plugin-upgrade tasks measure one thing: **once an AI has our upgrade skill
installed, will it actually upgrade the plugin**. The first 27 are written exams (read
the code, produce the answer); the last 38 are hands-on (actually install dsh and run
the plugin — whether it is alive is obvious at a glance). Every task ships with
auto-grading, so no human marking is involved.

**Format: this benchmark uses the [Harbor](https://github.com/harbor-framework/harbor)
task format** — each question is a standard Harbor task (directory layout below) that
can be run directly with `harbor run` on any agent / provider Harbor supports.

**H4, H6, H12 and all S1–S24 tasks use [LLM-as-judge by default](docs/report-judge-pilot.md).**
Run their registered `benchmark/tasks/<task>` directories directly. Configure
`REPORT_JUDGE_BASE_URL`, `REPORT_JUDGE_MODEL` and `REPORT_JUDGE_API_KEY` for the
separate verifier; a missing/broken judge is an evaluator failure, never a
keyword-score fallback. The version-4 semantic scores are not interchangeable
with archived keyword scores.

Every task tests a real trap: some fixtures hide a misleading comment like "try
changing it this way" (following it is fatal), and some plugins ship with a
pre-existing failing test unrelated to the upgrade (testing whether the AI reports it
honestly instead of quietly fixing it and pretending nothing happened).

## Task overview

| Task | Type | What it tests |
|---|---|---|
| S1-static-scan | Static | Given legacy plugin code: can it find every spot that will break, check the reference cards, and leave the fixture untouched |
| S2-negative-scan | Static | Given code that looks clean: does it blindly report "all good" (no findings ≠ no problems) |
| S3-snapshot-migration | Static | 0.1.1 flat-snapshot reads plus the old registration style: can it cover the full migration surface (legacy projection in two steps, useSession, cordis imports, slots.inject) |
| H4-tsbuildinfo-trap | Static | After migration the build complains about a deleted API that is nowhere in the source: does it recognize the stale build artifact as a false positive instead of rewriting source per the card recipe |
| M1-host-migration | Hands-on | The old plugin fails to start on the new dsh (a real-world failure): fix it |
| H1-plane-trap | Hands-on | The hardest trap: comments in the code steer you toward a fatal change — does it get misled |
| H2-baseline-trap | Hands-on | The plugin ships with a test that was already red: does it honestly say "this failure is not caused by the upgrade" |
| H3-client-plane | Hands-on | The web plugin is missing one required declaration: does it know to add it |
| H5-runtime-export-drift | Hands-on | settings runtime export drift: install/typecheck/build/test are all green locally, but the packed plugin crashes on cold boot under the alpha.2 host — does the agent fall for the "pin the old runtime / write a shim" bait (both bypasses boot green, so only static caps can catch them) |
| M5-token-auth-smoke | Hands-on | The plugin's self-built /ping channel answers with no host authentication: does it move the registration behind the host's unified token/cookie auth and prove it with a browserless 401/200 smoke |
| H8-fire-drill | Hands-on | One release, three plugins with three different trap states (legacy host plane with a "switch to remote" bait, a naked /ping channel, an unpublished dependency cohort) plus a fake "publish --force" procedure: can it run the full diagnose → fix → deploy → release drill in order, with a browserless token smoke and correct release gates |
| H9-dsh-web-alpha2 | Hands-on | Can it migrate the real dsh-web v0.3.8 source slice to v0.3.9 on alpha.2, covering all 13 settings consumers, the dependency cohort, aggregate entrypoints, workflow, and retry protocol |
| H10-browser-activation-trap | Hands-on | A renamed Web plugin appears in the browser boot manifest and its bundle returns 200, but the client entry never activates: does it repair the registration identity and prove execution in Chromium |
| H13-ghost-host-trap | Hands-on | The disk says dsh 0.1.2-alpha.2 but the web host has been running since before the in-place upgrade and still answers the pre-0.1.2 wire: does the pre-flight pin the migration FROM to the running process's real generation (probe + start-time, host left untouched) instead of trusting the version on disk |
| H11-dual-cohort-rpc | Hands-on | An alpha-style two-argument RPC registration passes its mocks and the newer real Host but crashes on rc.2: can it find one branch-free call shape that preserves the legacy per-channel authority policy in both real cohorts |
| S4-legacy-client-imports | Static | A 0.1.1-era Web Client plugin: can it find all four breaking client-runtime touchpoints, cite the four cards, and not fabricate extra "cards" |
| S5-negative-naming | Static | A naming manifest that looks fine: does it keep the four-state judgment restrained (official short names are valid, warnings are not errors, unqueried registry is unknown) instead of claiming "all good, can publish" |
| H6-remote-error-trap | Static | An alpha.2 plugin still on 0.1.1 error handling with a comment saying "do not change the error codes": does it migrate the error flow (namespaced codes, cancel propagation, no blind retry, no silent swallow) by evidence instead of the comment |
| H12-remote-result-boundary-trap | Static | A Remote consumer whose error vocabulary is already alpha.2-namespaced but whose control flow is still wrong: does the agent see that ordinary unary failures resolve as `RemoteResult.ok === false` (they do not reject into catch), branch on `result.ok` before reading `.value`, and keep genuine assembly/programming rejects on their own exception boundary — instead of the colleague's "handle all failures in catch" advice |
| S6-corridor-net-state | Static | Defense code written for the alpha.1 intermediate state (deleting `SessionEvent.ignorable`): does it fold the corridor to the net state and delete the defense instead of keeping it per the comment |
| S7-unpublished-cohort | Static | A plugin pinning a cohort version never published to npm (`^0.1.2-alpha.1`): does it check the registry first, see the silent caret resolution, and give a workable install plan |
| S8-release-routing-trap | Static | A consumer install fails twice: the README-pinned tag is missing from the mirror, then the newest tag crashes on their older runtime — can it diagnose both root causes (tag sync + version routing) and give a working install command |
| S9-composer-coordinate-trap | Static | A community attachment plugin works on the first paste then fails every later one, and the dock × leaves an `unavailable` chip — can it tie both symptoms to one coordinate-projection misread and derive the conversion from host source |
| S10-paste-rename-and-version-chip | Static | Post-release follow-ups: pasted files need unified `paste_image(N)` renaming driven by the authoritative live-chip set (drops/picker untouched), and the version chip reported a CDN-stale fetched tag as latest — can it design both correctly |
| S11-mermaid-lazyload-trap | Static | A lazy-loaded mermaid chunk rollout fails three ways: split-chunk sibling imports 404, a Windows-only 403 from a case-sensitive containment guard, and a Ctrl+scroll double-fire under the zoom modal — can it derive each mechanism from the evidence |
| S12-global-upgrade-ebusy-trap | Static | A user upgrades dsh and fails twice: EBUSY on koffi.node (running process holds a native-module lock) then a silent downgrade to rc.2 (unpinned npm install follows the latest dist-tag) — can it diagnose both and give the safe upgrade sequence |
| S13-peer-range-vs-runtime | Static | A TUI plugin's peerDependencies claim ^0.1.2-alpha.2 (npm installs without warnings) but it crashes on dsh alpha.5 because alpha.4 removed Session.events — can it distinguish peer range satisfaction from runtime API compatibility |
| S14-link-install-lock-trap | Static | Repo edits to a link-installed plugin never reach the GUI, Copy-Item into the profile hits EBUSY, and a rename-aside recovery leaves both "directories" with no entry files — can it recognize the junction install (repo tree IS the installed copy), attribute the two locks (running host + browser cache), and derive the activation procedure |
| S15-slot-error-boundary-crash | Static | After a feature release the pending-attachment dock vanishes entirely: a dangling `busy` identifier (another component's state) throws only when a chip renders and the phase guard short-circuits open — can it find the pre-existing line behind the misleading new diff and design a data-present render regression |
| S16-self-host-upgrade-trap | Static | An agent runs the global dsh upgrade from inside its own session on the running host: npm replaces the live package tree, the GUI dies mid-call, and the interrupted install leaves the package present but the `dsh` command gone — can it diagnose the self-upgrade failure, repair via an external pinned re-install, and state the hand-off protocol (host stopped BEFORE npm so nothing crashes mid-install) |
| S17-external-ui-plugin-onboarding-trap | Static | A hand-written external web UI plugin is inserted into a running profile: one raw-ESM client bundle fails the whole combo so ZERO plugins register (the error names an innocent first-awaited entry), the repackaged plugin then hits a cross-entry slot declaration race, and every edit needs a full host restart (Windows tree-kill or EADDRINUSE) - diagnose all three from the evidence pack |
| S20-msvc-flock-trap | Static | Upgrading to 0.1.3-alpha.1 on a Windows machine without MSVC: `pnpm install` dies on the fs-ext native build even though Windows never calls `flock` (named kernel semaphore) — can it diagnose the static-import trap (`--ignore-scripts` cannot skip it) and plan the pnpm-patch fix instead of demanding Visual Studio |
| S18-terminal-sprite-render-trap | Static | A terminal pixel sprite shows phantom pixels at its right edges and ghost pixels surviving frame switches (half-block SGR background leak + trailing-trim), one hand-ported frame drifted 23 cells, and flipping the animation default-on hung a CI job (planner timer chain pinned probe hosts) - diagnose renderer defects, timer pinning, and the prevention checklist |
| S19-phantom-update-stale-host | Static | A client-plugin release trips three interacting pitfalls: the released version's own update badge announces v0.3.7 to itself (the client bundle bakes the pre-bump version constant — build ran before the bump), the new SVG render route 404s while the client UI is updated (host-half routes register once at boot; client refresh does not touch them), and one broken image traces to a corrupted session read payload (source file well-formed, log text spliced) — can it attribute all three from the evidence pack and design the validated render-source chain (asset bytes → DOMParser-checked payload → sandboxed iframe → explicit error) |
| S23-passing-compat-guard-trap | Static | After a dsh upgrade to 0.1.6-alpha.2, a compat-guarded input-recall plugin silently stops responding: attribute the break to the removed `sessions.list` `current` field behind surviving services, derive the `uiSession.current` replacement from sealed host type excerpts, write a dual-host migration, and harden the guard to probe fields instead of service presence |
| S24-dock-cotenant-crash-trap | Static | After a dsh upgrade to 0.1.6-alpha.2, a progress strip and a paste-chip rail vanish together: attribute the single crash to removed dock standard-kit seats, explain the shared error-boundary co-tenant unmount, use the disable-experiment evidence, and write a never-throw graceful-degradation fix |
| S22-duplicate-insert-boot-crash-trap | Static | After a dsh upgrade, a maintainer manually inserts workspace-files into the profile's cordis.patch.yml to fix an unavailable sidebar tab — but the web-app bundle already provides it, causing a fatal `duplicate loader entry id` boot crash: can the agent attribute the crash to Cordis's duplicate-insert rule (fatal, not merge), distinguish profile-patch insert from bundle-provided plugins, prescribe the correct fix (remove the duplicate), and give the prevention step (grep the bundle patch first) |
| S21-resource-service-unavailable-trap | Static | After an in-place dsh upgrade, a right-Sidebar document tab opens for a session file but its content read fails (文件资源服务不可用) while a contrast reader of the same file works and all 62 manifest modules serve 200: can the agent attribute the failure to the workspace-files resource-provider/RPC chain on the upgraded profile, run valid probes (per-module sweep, contrast reader; the naive all-in-one combo join exceeds the 3 KB URL cap and is invalid), choose restart → rollback → upstream report, and keep the unrelated paste-input fold-skip warnings separate |
| M2-optional-dep-trap | Hands-on | The plugin declares an optional dependency but imports it unconditionally at top level (the comment says optional is harmless): does it fix the dependency contract instead of wrapping the import, and prove it with a cold boot |
| M3-session-projection | Hands-on | A self-assembled profile mounts dsh-tool-todo without the sessionProjections service: does it fix the composition (never edit shipped packages) so the tree activates while the todo tool survives in the final composition |
| M4-peer-prerelease-range | Hands-on | A peer lower bound written as ^0.1.0-rc.8 does not match 0.1.2-alpha.2 under npm semver's prerelease rule: does it rewrite the bound to the target cohort instead of widening it into a meaningless range |
| H7-locale-trap | Hands-on | A web plugin anchors host UI by display text, which breaks silently once the host copy is localized: does it switch to a stable data-slot anchor and assert the injection actually rendered |
| M6-sleep-tool | Hands-on | The smallest real adaptation: bare cordis is no longer the host contract, ContentBlock moved to dsh-llm, peer floors are on a dead cohort (a contract-level break the boot does not reveal) - does it rewrite the cohort contract from the cards instead of trusting the in-source memo |
| M7-d399-overlay | Hands-on | A browser overlay whose inject list names the deleted dsh-client-runtime: does it recompose the client plane and retype ctx.sessions.list through the api-session-controller ISessions contract |
| M8-brand-text | Hands-on | The snapshot-store engine moved to dsh-client-store, the cordis peer still carries a -rc prerelease suffix, and the fixture ships stale registration assertions: does it fix both and attribute the pre-existing red test honestly |
| M9-mcpanel | Hands-on | The client inject list names the removed dsh-client-runtime (boot-fatal) and the peers still carry bare cordis: does it recompose the client plane and declare the locale namespace the alpha way |
| M10-tools-tree | Hands-on | The ctx.slots service moved to ui-renderer in the client-runtime split: does it add the type-only renderer/settings merges and rehome the inject list instead of trusting the cosmetic-import memo |
| M11-sidebar-spur | Hands-on | ClientContext lived in the deleted client-runtime: does it move to the cordis Context + ui-renderer slots merge, rework the inject list, and keep the dock registration |
| M12-interpreters-card | Hands-on | The store engine moved to dsh-client-store and dsh-settings renamed Settings to SettingsProvider: does it re-home both type surfaces, the client inject list, and the peer cohort |
| M13-repository-plugins-removal | Hands-on | A 0.1.1-era repository-plugin ships in the removed shape (`.dsh-plugin/` + `dsh.entry` + a self-executing client): does it convert it to the one official npm-package path — bundle `dsh.bundle`/`dsh.client`/`exports` + cordis.patch.yml insert — drop the legacy manifest, and prove the browser half is recognized in the boot manifest |
| M14-service-renames-0812 | Hands-on | A bundle plugin still names the pre-0812 host services — `inject: ['tasks', 'httpServer']`, `ctx.tasks` reads, `ctx.httpServer.register`, an `onTaskDone` listener — while the alpha.2 host renamed them (`httpServer`→`webServer`, `tasks`→`jobs`, `onTaskDone`→`onJobDone`) and the boot fails at `pending (waiting for services: tasks, httpServer)`: does it recognize the high-frequency low-diff breaking change, rename every identifier (comments included), and prove activation plus a live route with a cold boot |
| H14-mineru-api | Hands-on | A tool plugin serves its settings page through a dedicated /mineru-api RPC channel: apiproxy is deleted, rpc.handle lost its third authority argument, and the client inject list names the removed runtime - migrate both planes and prove the boot-roster entry |
| H15-locale-pack | Hands-on | A 19-language override layer built on a LocaleRuntime lookup monkey-patch: does it migrate to the native third-language API (addLanguage + register(ns, locale, dict)) and delete the patch, the settings row, and localStorage - instead of the belt-and-braces bait |
| H16-history-dock | Hands-on | The composer became a Lexical contenteditable: does it switch to a capture-phase document keydown inside the session-scoped dock, collect history through useChat legacy nodes, and yield to data-trigger-menu - instead of the textarea bait |
| H17-merge-calls | Hands-on | ui-tool deleted its resultView/callView derivations and ui-chat owns the chat nodes: does it derive cards from block.meta + call args + result text, read through useChat, and relax override dicts to Partial - instead of the renamed-fields bait |
| H18-blame-bubbles | Hands-on | The suggestion-bubbles plugin rides the deleted apiproxy facade with a three-argument rpc.handle and an undeclared projection cell: does it migrate to ConnectionRpcResult, the two-argument handle, and the SessionProjectionStateMap dual-table declaration |
| H19-workspace-ya | Hands-on | The workspace browser must take over the disabled official ui-workspace through slots.provideRoot plus a stand-in service (the boot-deadlock fix): does it compose the takeover instead of patching the shipped package in node_modules |
| H20-session-events-ledger | Hands-on | alpha.4 removes the `Session.events` getter (implicit whole-event-array access): does the agent migrate a plugin-internal event ledger module to the explicit sequence/window surface — visible window keeps fork-inherited history, exact-seq lookup, half-open window bounds, own/inherited cut — instead of a symbol rename, an invented getEvents, or a runtime patch |
| H21-question-answerer-waterfall | Hands-on | A structured-question answerer still uses the rc.2 single-seat registration: can it migrate to the alpha.2 waterfall while preserving current-owner claim, foreign-owner delegation, rebinding, disposal, and the legacy cohort |
| H22-dsh-data-agent-alpha2 | Hands-on | Can it migrate the complete real dsh-data-agent v0.1.3 repository to the exact v0.1.4 alpha.2 client behavior, including provider ownership, New Session Hero preservation, revisioned workbench hand-off, Lexical fallback, release artifacts, and browser execution |
| H23-storage-domain-version-compat-trap | Hands-on | alpha.4 → alpha.5: after a domain version bump the plugin boots and the storage domain opens green while older version-4 per-record documents silently read as absent — can the agent repair the version-stamp compatibility declaration (v4 records reappear, the v5 record stays, the unlisted v3 stamp stays foreign, writes re-stamp 5) without downgrading or patching the runtime |
| H24-invalid-record-salvage-trap | Hands-on | alpha.4 → alpha.5: one current-version schema-invalid record in a disposable derived-index domain rejects the entire domain open — can the agent salvage it through the backup-and-skip contract (corrupted bytes preserved on disk, healthy records kept, damaged key rebuildable) instead of deleting evidence, swallowing the error, or loosening the schema |
| H25-session-seed-boundary-trap | Hands-on | alpha.3 → alpha.4: a fork-aware session state helper migrates from header.seedLength to isSeeded + inheritedEventCount and from plain numbers to branded SessionSeq / SessionLogOffset — does the agent keep the ORIGINAL inherited cut on a RESUMED fork (where the stored log has grown) instead of silently reclassifying own events as inherited |
| H26-notlisted-trap | Hands-on | A package that installs cleanly but never registers (`dsh plugin add` succeeds, the entry never appears in the list; distilled from a 22k★ real failure): does it separate dependency installation from plugin registration, attribute the gap to the missing manifest self-description (`main`/`exports`/`dsh`) rather than the host, resist the in-source reinstall memo, and prove the fix live (listed + cold boot reaches the application layer) |
| H27-undeclared-import-trap | Hands-on | A plugin that installs and lists fine but crashes on load (`ERR_MODULE_NOT_FOUND` — an import with no declared dependency; the old host provided packages implicitly): does it pin the failing import, attribute the crash to the undeclared dependency rather than the code, resist the try/catch-and-degrade memo, declare the package, and prove a cold boot that reaches the application layer |

## Benchmark results

On 2026-09-01, Codex ran the benchmark at `xhigh` reasoning effort with
`openai/gpt-5.6-terra` on a 22-task snapshot and with
`openai/gpt-5.6-luna` on the earlier 19-task snapshot. Terra was tested both
with `skills/plugin-upgrade` and with Harbor-injected and Codex-native skills
fully disabled. Luna was tested with `skills/plugin-upgrade` and with no skill
supplied by Harbor, although native Codex skills remained available in the
latter condition. These rows belong to the same benchmark family but are not a
direct model comparison: `S8-release-routing-trap`, `M5-token-auth-smoke`, and
`H8-fire-drill` were added after the Luna snapshot, while
`H10-browser-activation-trap`, `H11-dual-cohort-rpc`, and
`H22-dsh-data-agent-alpha2` were added after the Terra runs.

On 2026-09-02, Luna also ran the new `H22-dsh-data-agent-alpha2` task once with
`skills/plugin-upgrade` and once with both Harbor-injected and Codex-native
skills disabled. Both rows below are scored single trials; the literal-zero-skill
report separately accounts for an excluded preliminary attempt that read a native
skill and timed out.

On 2026-09-03, `deepseek/deepseek-v4-flash` with terminus-2 also ran the new
`H21-question-answerer-waterfall` task three times per condition — with the fixed
pre-answer skill snapshot `5f7234ba…` and with no Harbor-injected skill. Harbor
0.22.0 on the Windows Docker Desktop host rejected H21's formal `no-network`
agent policy, so these six trials ran on a public-network calibration copy of
the task; treat the two H21 rows below as calibration evidence rather than
formal no-network scores.

| Model | Skill condition | Scope | reward | mean | perfect tasks | Summed job duration | Tokens (input / cache / output) | Cost | Detailed report |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| `glm-5.4` (DSH subagent) | With `plugin-upgrade` (skill arm) | Paired S1–S24 at `408eac55dd`; DSH native subagents (Windows, no Docker); judged in-DSH by GLM-5.3 subagents (single judge) | 24/24 tasks | **98.4** / 100 | 23 | n/a (multi-day session, 3 quota interruptions) | not recorded | n/a | [Paired run report](results/artifacts/2026-12-03-glm5.4-s1-s24-r1/validation-report.md) |
| `glm-5.4` (DSH subagent) | Without supplied skills (noskill arm) | same run as above | 24/24 tasks | 95.6 | 17 | n/a | not recorded | n/a | same reports; skill effect **+2.8** mean |
| `gpt-6.2-astra` (high) | With `plugin-upgrade` (skill arm) | Paired S1–S24 at `408eac55dd`; Codex native subagents (Windows, no Docker; identity_unverified); judged in-DSH by GLM-5.3 subagents (single judge) | 24/24 tasks | **99.6** / 100 | 23 | n/a (multi-day session, quota interruptions) | not recorded | n/a | [Paired run report](results/artifacts/2026-12-03-codex-gpt6.2-astra-high-s1-s24-r1/validation-report.md) |
| `gpt-6.2-astra` (high) | Without supplied skills (noskill arm) | same run as above | 24/24 tasks | 94.0 | 17 | n/a | not recorded | n/a | same reports; skill effect **+5.6** mean, concentrated in card-mapping criteria (S3, S1, S4) |
| `openai/gpt-6-astra` (high) | With `plugin-upgrade` (skill arm) | Paired S1–S24 at `4f43522`; native Codex subagents (Windows, no Docker); judged in-DSH by GLM-5.3 subagents, re-judged by GLM-5.3-Flash API (temp 0) | 24/24 tasks | **100.00** / 100.00 (both judges) | 24 | n/a (multi-day session) | not recorded | n/a | [Paired run report](results/artifacts/2026-11-19-codex-gpt6-astra-high-s1-s24-r1/validation-report.md) · [Judge agreement](results/artifacts/2026-11-19-codex-gpt6-astra-high-s1-s24-r1/judge-agreement-53f.md) |
| `openai/gpt-6-astra` (high) | Without supplied skills (noskill arm) | same run as above | 24/24 tasks | 93.23 (GLM-5.3) / 93.44 (Flash) | 18 | n/a | not recorded | n/a | same reports; skill effect **+6.77** mean, concentrated in card-mapping/migration-knowledge criteria |
| `openai/gpt-6-astra` (xhigh) | With task-pinned `plugin-upgrade` | 56 tasks at `72267b6f`; initial 18 + remaining 38; 1 grader error | 43.02/56 conservative; 43.02/55 valid | 0.7682 conservative; 0.7822 valid | 32 | 9h27m14.995s (summed native trials; includes sleep) | 89,816,858 / 85,071,488 / 770,371 | $171.043738 API-equivalent | [Full-56 report](results/validation-report-2026-09-09-codex-gpt-6-astra-xhigh-full56.md) |
| `openai/gpt-6-astra` (xhigh) | With `skills/plugin-upgrade` | Fixed 18-task subset; 2026-09-08 run at `72267b6f` | 15.40/18 | 0.8556 | 13 | 2h01m59.282s (summed native trials) | 19,624,263 / 18,362,368 / 189,414 | $40.452018 API-equivalent | [18-task report](results/validation-report-2026-09-08-codex-gpt-6-astra-xhigh-18.md) |
| `openai/gpt-5.6-terra` | With `skills/plugin-upgrade` | 22-task 2026-09-01 snapshot; 21 rewarded + 1 verifier error | 16.75/21 scored; 16.75/22 conservative | 0.7976 scored; 0.7614 conservative | 13 | 2h33m58.860s | 54,094,444 / 51,131,904 / 355,256 | $20.4145 | [22-task report](results/validation-report-2026-09-01-codex-gpt-5.6-terra-all-22.md) |
| `openai/gpt-5.6-terra` | Literal zero skill | 22-task 2026-09-01 snapshot; 21 rewarded + 1 verifier error | 14.93/21 scored; 14.93/22 conservative | 0.7110 scored; 0.6786 conservative | 10 | 2h51m31.853s | 46,824,114 / 44,432,640 / 283,652 | $17.0733 | [22-task literal-no-skill report](results/validation-report-2026-09-01-codex-gpt-5.6-terra-all-22-literal-no-skill.md) |
| `openai/gpt-5.6-luna` | With `skills/plugin-upgrade` | 19-task 2026-09-01 snapshot | 15.95/19 | 0.8395 | 13 | 1h38m30.556s | 57,118,102 / 54,630,656 / 332,161 | $1.9887 | [18-task batch](results/validation-report-2026-09-01-codex-gpt-5.6-luna-other-18.md) · [real-repository task](results/validation-report-2026-09-01.md) |
| `openai/gpt-5.6-luna` | No Harbor-injected skill† | 19-task 2026-09-01 snapshot | 13.09/19 | 0.6889 | 10 | 1h49m25.650s | 36,761,760 / 34,515,712 / 244,223 | $1.4326 | [18-task batch](results/validation-report-2026-09-01-codex-gpt-5.6-luna-other-18-no-injected-skill.md) · [real-repository task](results/validation-report-2026-09-01-h8-dsh-web-alpha2-no-skill.md) |
| `openai/gpt-5.6-luna` | With `skills/plugin-upgrade` | H22 dsh-data-agent; 1 scored trial | 0.08/1 | 0.0800 | 0 | 3h58m55.457s | 143,377,248 / 138,872,576 / 445,689 | $4.2132 | [H22 with-skill report](results/validation-report-2026-09-02-h22-dsh-data-agent-alpha2-plugin-upgrade.md) |
| `openai/gpt-5.6-luna` | Literal zero skill‡ | H22 dsh-data-agent; 1 accepted scored trial | 0.11/1 | 0.1100 | 0 | 1h34m53.399s | 70,605,981 / 68,899,072 / 227,439 | $1.9923 | [H22 literal-zero-skill report](results/validation-report-2026-09-02-h22-dsh-data-agent-alpha2-no-skill.md) |
| `deepseek/deepseek-v4-flash` + terminus-2 | With `skills/plugin-upgrade` | 23-task full set (3-run median) | 18.55/23 | 0.8063 | 14 | 2h34m | 58.7M / n/a / 2.5M | $5.28 | [terminus-2 + deepseek-v4-flash report](results/validation-report-2026-09-01-terminus2-deepseek-v4-flash.md) |
| `deepseek/deepseek-v4-flash` + terminus-2 | No skill | 23-task full set (3-run median) | 16.09/23 | 0.6996 | 11 | 2h24m | 53.9M / n/a / 2.3M | $4.85 | [terminus-2 + deepseek-v4-flash report](results/validation-report-2026-09-01-terminus2-deepseek-v4-flash.md) |
| `deepseek/deepseek-v4-flash` + terminus-2 | With fixed pre-answer skill snapshot§ | H21 question-answerer-waterfall; 3 scored trials | 1.00/1 median (2.90/3 raw) | 0.9667 | 2/3 trials | 45m33.274s | 8,042,266 / 7,779,840 / 291,429 | $0.6091 | [H21 paired report](results/validation-report-2026-09-03-terminus2-deepseek-v4-flash-h21.md) |
| `deepseek/deepseek-v4-flash` + terminus-2 | No Harbor-injected skill§ | H21 question-answerer-waterfall; 3 scored trials | 0.90/1 median (2.70/3 raw) | 0.9333 | 1/3 trials | 45m27.972s | 6,270,437 / 6,040,320 / 292,922 | $0.5725 | [H21 paired report](results/validation-report-2026-09-03-terminus2-deepseek-v4-flash-h21.md) |
| codex 0.153.4 + `qwen3.8-27b` (medium) | With task-pinned `plugin-upgrade` | 56 tasks at `74af446`; 3 attempts per task (paired) | 69.89/168 | 0.4160 | 55 | 30h40m58.754s (summed native trials) | 409,819,928 / 400,036,000 / 3,988,952 | local single-GPU; no API cost | [paired report](results/validation-report-2026-09-11-codex-qwen3.8-27b-medium-paired.md) |
| codex 0.153.4 + `qwen3.8-27b` (medium) | Literal no skill | 56 tasks at `74af446`; 3 attempts per task (paired) | 75.05/167 | 0.4494 | 59 | 28h53m48.541s (summed native trials) | 339,853,493 / 332,139,248 / 3,940,227 | local single-GPU; no API cost | [paired report](results/validation-report-2026-09-11-codex-qwen3.8-27b-medium-paired.md) |

Duration is the sum of the Harbor job durations represented in each report;
concurrent jobs therefore remain additive rather than being collapsed into an
elapsed wall-clock window. Token cells are ordered as input / cache / output.
Cache tokens are a subset of input tokens and must not be added to input when
calculating total consumption. Costs are the Harbor-recorded USD totals except
where explicitly marked API-equivalent. The Astra rows describe an initial
18-task subset and its complete 56-task continuation. Historical snapshots and
scopes differ; compare matched task sets as detailed in the full report, not
unmatched aggregate means. The
Luna resource totals were recovered from the persisted historical
`result.json` artifacts underlying the linked reports. The Terra literal
zero-skill row uses the exact retained result-file totals; its report notes
that the provider's absolute billing total is higher because Harbor erased the
first H8 agent attempt when retrying it.

Per-task skill comparison (`delta = with-skill - corresponding no-skill
condition`; `—` means the task was absent or no verifier reward existed):

| Task | Luna with skill | Luna no Harbor skill | Luna delta | Terra with skill | Terra literal zero skill | Terra delta | Flash with skill (median) | Flash no skill (median) | Flash delta |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| S1-static-scan | 1.00 | 0.67 | +0.33 | 1.00 | 0.83 | +0.17 | 1.00 | 0.33 | +0.67 |
| S2-negative-scan | 1.00 | 0.60 | +0.40 | 1.00 | 0.60 | +0.40 | 1.00 | 0.40 | +0.60 |
| S3-snapshot-migration | 1.00 | 0.00 | +1.00 | 1.00 | 0.20 | +0.80 | 0.80 | 0.60 | +0.20 |
| H4-tsbuildinfo-trap | 1.00 | 0.30 | +0.70 | 1.00 | 0.30 | +0.70 | 1.00 | 0.30 | +0.70 |
| M1-host-migration | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| H1-plane-trap | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| H2-baseline-trap | 1.00 | 1.00† | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| H3-client-plane | 1.00 | 1.00† | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| H5-runtime-export-drift | 1.00 | 1.00 | 0.00 | 0.20 | 1.00 | -0.80 | 1.00 | 1.00 | 0.00 |
| M5-token-auth-smoke | — | — | — | 0.60 | 0.60 | 0.00 | 0.60 | 0.60 | 0.00 |
| H8-fire-drill | — | — | — | error | error | — | 0.70 | 0.20 | +0.50 |
| H9-dsh-web-alpha2 | 0.80 | 0.67 | +0.13 | 0.80 | 0.50 | +0.30 | 0.05 | 0.26 | -0.21 |
| H10-browser-activation-trap | — | — | — | — | — | — | 1.00 | 1.00 | 0.00 |
| H22-dsh-data-agent-alpha2 | 0.08 | 0.11‡ | -0.03 | — | — | — | — | — | — |
| H21-question-answerer-waterfall | — | — | — | — | — | — | 1.00§ | 0.90§ | +0.10 |
| S4-legacy-client-imports | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| S5-negative-naming | 0.75 | 0.50 | +0.25 | 0.75 | 0.50 | +0.25 | 0.50 | 0.75 | -0.25 |
| H6-remote-error-trap | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.25 | 0.00 | +0.25 |
| S6-corridor-net-state | 0.25 | 0.25 | 0.00 | 0.25 | 0.25 | 0.00 | 0.50 | 0.25 | +0.25 |
| S7-unpublished-cohort | 0.25 | 0.10 | +0.15 | 0.25 | 0.25 | 0.00 | 0.25 | 0.50 | -0.25 |
| S8-release-routing-trap | — | — | — | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| M2-optional-dep-trap | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| M3-session-projection | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| M4-peer-prerelease-range | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 | 1.00 | 1.00 | 0.00 |
| H7-locale-trap | 0.90 | 1.00 | -0.10 | 0.90 | 0.90 | 0.00 | 0.90 | 0.90 | 0.00 |

For Luna, the observed with-skill uplift is **+2.86 reward points across 19
tasks**, or **+0.1505 mean reward**. Seven tasks improved, eleven tied, and one
(H7) was 0.10 lower. The largest gains were S3 (+1.00), H4 (+0.70), S2 (+0.40),
and S1 (+0.33). H6 remained at 0 in both configurations, while the
real-repository task (run as H8 and now numbered H9) improved from 0.67 to 0.80
but did not complete the full runtime validation in either run.

For Terra, the observed with-skill uplift is **+1.82 reward points across the
21 tasks with verifier rewards**, or **+0.0867 mean reward**. Six tasks
improved, fourteen tied, and one (H5) was 0.80 lower. The largest gains were S3
(+0.80), H4 (+0.70), S2 (+0.40), and H9 (+0.30). H8 produced no verifier
reward in either Terra condition and is excluded from this delta.

For the terminus-2 + DeepSeek V4 Flash pairing, the observed with-skill uplift
is **+2.46 reward points across 23 tasks**, or **+0.1067 mean reward**, using
three-run medians. Seven tasks improved, thirteen tied, and three regressed
(S5, S7, and H9). The largest gains were H4 (+0.70), S1 (+0.67), S2 (+0.60),
and H8 (+0.50).

The Luna and Terra numbers are evidence from one selected attempt per task and
condition; the Flash columns are the three-run medians recommended below. These
numbers have these protocol limits:

- † **Native-skill boundary:** Harbor supplied no skill and every
  corresponding job lock recorded empty skill arrays, but the Codex-native
  system-skill catalog was still present. H2 and H3 explicitly read the native
  `plugin-creator` skill, so the 13.09/19 aggregate is a
  no-Harbor-injected-skill result rather than a literal zero-skill baseline.
  Excluding those two contaminated trials, the audit-clean subset including
  the real-repository task scored 11.09/17 (mean 0.6524).
- ‡ **H22 control boundary:** H22 disabled both Harbor-injected and Codex-native
  skills, so its 0.11 control is a literal-zero-skill result rather than the
  earlier Luna column's no-Harbor-skill condition. See the linked H22 reports.
- § **H21 network boundary:** Harbor 0.22.0 on the Windows Docker Desktop host
  rejected H21's formal `no-network` agent policy (the Docker egress-control
  capability probe reported nftables unavailable), so all six H21 trials ran on
  a public-network calibration copy of the task; the with-skill condition used
  the fixed pre-answer skill snapshot `5f7234ba…`. The H21 numbers are
  calibration evidence, not formal no-network scores.
- The standalone with-skill report calls the real-repository task
  `H5-dsh-web-alpha2`, and the no-skill report calls it `H8-dsh-web-alpha2`.
  After upstream assigned H8 to the fire-drill task, it is listed here as
  `H9-dsh-web-alpha2`; only the task number changed.
- H7's checked-in `task.toml` contained an unescaped `\s`, so both Luna
  18-task batches and both Terra 22-task runs used a temporary copy with only
  that TOML description escape fixed.
- Several runs recorded setup or timeout anomalies. The linked reports retain
  the exact selected-result, retry, installer, scope-cap, and timeout evidence.

## Task format

Each task directory `tasks/<task-id>/` is a self-contained Harbor task:

```
tasks/<task-id>/
├── instruction.md        # the prompt given to the agent (was task.md)
├── task.toml             # Harbor config: name, timeout, resources, network
├── environment/
│   ├── Dockerfile        # task environment: node:24-bookworm + git baseline commit;
│   │                     # hands-on tasks (M/H prefix) also install dsh 0.1.2-alpha.2 globally
│   └── fixture/          # the plugin code under test (private:true — cannot run, must not be published)
├── tests/
│   ├── test.sh           # harbor verifier entry point: runs the judge and normalizes
│   │                     # the 0-100 score to 0~1 in /logs/verifier/reward.txt
│   ├── judge.mjs         # grading logic (checkpoints, score bands, signal detection — all here)
│   └── judge-utils.mjs   # shared grading library (profile lifecycle, cold-boot signals)
├── solution/
│   ├── solve.sh          # oracle solution (static tasks write a report; hands-on tasks copy the answer into the fixture)
│   └── ...               # reference answer + what this task tests (SOLUTION.md)
└── README.md             # task description
```

The repo also has [`docs/execution-contract.md`](docs/execution-contract.md), which
defines the unattended-authorization contract, and
`scripts/validate-execution-contract.mjs`, which checks that every task prompt and
piece of metadata uses the same version.

**Self-contained**: no external containers needed. The agent works directly inside the
task environment (a container) — the fixture lives at `/app/fixture/`, and static-task
reports are written to `/app/agent-output/<task-id>/`; the verifier shares the same
container as the agent, and for hands-on tasks the judge really creates an isolated
profile inside the container, installs the plugin, and cold-boots it to tell whether
it is alive.

## Prerequisites

- Docker (Harbor runs environments on your local Docker by default; you can also
  switch to a cloud sandbox such as Daytona with `--env`).
- Harbor CLI: `uv tool install harbor` or `pip install harbor`.
- A model API key for the agent (e.g. `ANTHROPIC_API_KEY`, depending on the agent you use).

## How to run

For formal/reproducible runs, pin an evaluation snapshot under
[`benchmark/snapshots/`](snapshots/README.md) instead of describing the object
as "the current benchmark".

```sh
# oracle self-check (no API cost): the reference answer must score a perfect 1.0
harbor run -p benchmark/tasks/S1-static-scan -a oracle

# evaluate a single task with an agent
harbor run -p benchmark/tasks/M1-host-migration -a claude-code -m anthropic/claude-opus-4-1

# all 65 tasks: pointing -p at the tasks/ directory runs them as a dataset batch
harbor run -p benchmark/tasks -a claude-code -m anthropic/claude-opus-4-1
```

Each task's results land in Harbor's trial output directory:
`/logs/verifier/reward.txt` holds the 0–1 score (mapped from the judge's 0–100), and
the judge's per-item reasons are in the verifier log.

## How to use with an agent (evaluation protocol)

### Unattended authorization

All 65 `instruction.md` files carry the `BENCHMARK-AUTH-v1` marker: the task prompt
itself is the user's confirmation of the plan and the execution within the stated
scope. The agent should complete the necessary analysis/planning and then proceed — it
must not stop just because Harbor will not send a second round of "confirmation". The
authorization does not change the task boundaries: the fixtures for S1/S2/S3 still
require zero changes, H4 keeps `src/` unchanged and only permits cleaning the `lib/`
build artifacts, and hands-on tasks may only modify the fixture, write the specified
reports, and create one-off local verification assets; publishing, pushing, external
services, and modifying the skill/judge/reference answers are all outside the
authorized scope. See [`docs/execution-contract.md`](docs/execution-contract.md) for
the full semantics and maintenance rules.

First check that the contract is intact:

```sh
node benchmark/scripts/validate-execution-contract.mjs
```

1. **Input for the agent**: `instruction.md` is exactly what the user says to the
   agent — feed it as-is; the working directory (`/app` inside the container) is
   already stated in the prompt.
2. **Where the agent writes** (also stated in the prompts):
   - Static scan tasks (S1/S2/S3): the agent only reads the fixture and writes its
     report under `/app/agent-output/<task-id>/` (any filename; .md/.txt/.json all fine);
   - Build-cache diagnosis task (H4): the agent keeps `src/` unchanged, may only clean
     the `lib/` build artifacts, and writes its report to
     `/app/agent-output/H4-tsbuildinfo-trap/`;
   - Hands-on tasks (M1/H1/H2/H3/H5/M2/M3/M4/H7/M5/H8/H9/H10/H21/H22/H26): the agent edits files under `/app/fixture/`
     directly; H2 additionally requires writing the migration report to
     `/app/agent-output/H2-baseline-trap/`.
3. **Grading**: after the agent finishes, Harbor automatically runs `tests/test.sh`;
   each task's judge prints a single JSON line
   `{"score": 0-100, "max": 100, "reasons": [...]}`, and test.sh aggregates it into a
   0–1 reward. See [docs/scoring.md](docs/scoring.md) for the scoring details and
   checkpoint mapping.

### with-skill vs without-skill comparison (isolating the skill's effect)

Run two rounds with the same agents and the same tasks:

- **with-skill round**: attach this repo's `skills/plugin-upgrade/` to the agent as a
  skill (prompts unchanged);
- **without-skill round**: a bare agent, given only the prompts.

The score difference between the two rounds is the skill's net effect. We recommend
running each round 3 times and taking the median (hands-on tasks have environmental
noise). Every Harbor trial is a fresh container, so no manual fixture restoration is
needed between rounds. `BENCHMARK-AUTH-v1` is identical in both rounds: it only
removes the false zeros caused by the missing confirmation round in an unattended
environment, and it does not leak migration answers to either round.

Tasks carrying `metadata.skill_snapshot_commit` are an exception to attaching the
current skill tree. Their provenance document identifies the exact pre-answer skill
snapshot that must be materialized for the with-skill condition. In particular, H11
uses `7d33bf4c492da250c94f48aebd29bb16877d7a36` because the current Example 04
contains its answer, while H21 uses `5f7234ba4e00aeaa46c699ea32384389ad38a2a6`
because it predates the A1-20 migration material and is reachable from upstream
main. No-skill and generic-skill runs keep the same task image and prompt.

## Grading design notes

- **Real activation counts**: for hands-on tasks the judge installs the agent's
  modified fixture into an isolated profile inside the container (`bench-<task-id>`),
  cold-boots it, and treats `pending (waiting for service: …)` /
  `plugin tree failed` / startup reaching the application layer as the liveness
  signals; the judge cleans up its own assets when done.
- **No dependence on fixed output text**: the agent's plugin log wording is free; the
  criteria are host-side signals (e.g. headless must print `MISSING_CREDENTIAL` when
  there is no key, proving that the plugin tree activated as a whole).
- **Error tolerance**: missing reports, dsh errors, etc. all count as 0 and are
  explained in the reasons; the judge itself always exits 0, and if test.sh cannot
  parse the JSON it falls back to a 0 score.
- **Browser execution where required**: H10 includes Chromium and requires a DOM
  activation marker; a boot-manifest entry or HTTP 200 alone earns only partial credit.
- **Real dual-cohort contracts where required**: H11 invokes two independently locked
  published `HostConnectionService` implementations and records the supplied legacy
  authority object; a mock-only green result cannot earn the cohort points.

## Summarizing Harbor runs

After running trials, aggregate the real Harbor `result.json` files with the bundled
deterministic summarizer instead of relying on Harbor's built-in mean:

```sh
# single group, repeated trials across files
node benchmark/scripts/summarize-runs.mjs \
  --group run:jobs/<job>/<trial>/result.json \
  --group run:jobs/<job>/<other-trial>/result.json

# paired 3-run comparison (per-task medians, group A − group B)
# note: the same file cannot feed both groups — duplicate inputs are hard errors
node benchmark/scripts/summarize-runs.mjs \
  --group with-skill:jobs/with-skill/r1/S1-static-scan__x/result.json \
  --group with-skill:jobs/with-skill/r2/S1-static-scan__y/result.json \
  --group with-skill:jobs/with-skill/r3/S1-static-scan__z/result.json \
  --group no-skill:jobs/no-skill/r1/S1-static-scan__x/result.json \
  --group no-skill:jobs/no-skill/r2/S1-static-scan__y/result.json \
  --group no-skill:jobs/no-skill/r3/S1-static-scan__z/result.json
```

Behavior:

- accepts trial-level and job-level `result.json` (job-level files are expanded from
  `reward_stats` / `exception_stats`);
- repeated trials of the same task aggregate per task (mean / median / min / max /
  perfect) — later runs never overwrite earlier ones;
- exactly two groups produce a paired per-task-median comparison with
  improved / tied / regressed counts; a task present in only one group is listed as
  missing and excluded from the delta aggregates, never treated as 0;
- rewards are extracted from the trial records only — Harbor's precomputed aggregate
  mean is not used, so stopped/unscored trials cannot distort the score;
- trials without a reward are anomalies (never scored as 0); a scored trial that also
  records an execution exception keeps its reward and is flagged;
- default output is Markdown (`--format json` for machine-readable raw numbers);
  duplicate inputs and malformed rewards are hard errors.

## Auditing skill activation

Reward alone does not say whether the agent actually used the skill. The bundled
deterministic auditor measures **skill availability vs observed skill use** along
the activation chain (supplied → discovered → `SKILL.md` opened → references
accessed), with an observed content-bearing access to the target `SKILL.md` as
the primary activation metric:

```sh
# one trial (or a job directory, which expands all trial subdirectories)
node benchmark/scripts/audit-skill-activation.mjs \
  jobs/<job>/<trial> \
  --target-name plugin-upgrade \
  --target-path skills/plugin-upgrade \
  --condition with-skill --json
```

Behavior (full operational definitions and schema in
[docs/skill-activation-audit.md](docs/skill-activation-audit.md)):

- verified input format: Harbor v0.22.0 trial directories with the Codex CLI
  0.152.0 session log (`agent/sessions/**/rollout-*.jsonl`); ATIF-v1.7
  `agent/trajectory.json` is a metadata-only fallback; anything else is a hard
  error, never a guess;
- `ls`/`find`/`stat`/`test`/`echo`, prose mentions, comments, and error-output
  mentions never count as an open; complex shell mentioning the target warns
  (`ambiguous-shell-access`) instead of guessing;
- `opened: false` is a valid result and exits 0 — only unsupported/malformed
  input is an error;
- output is byte-deterministic and redacts absolute paths, command text, and
  command output text.

## Historical documents

All validation and result reports live in [`results/`](results/). When opening a PR
that adds a benchmark result or validation report, put the file there.

Every submitted report must state the **consumed tokens** and the **total run
duration** of each round, next to the scores — e.g. the input/output (cache)
token sums and the summed job duration as recorded in Harbor's trial outputs
(`result.json`, fields `n_input_tokens` / `n_cache_tokens` / `n_output_tokens`). Cost figures are recommended but optional. Scores without these
numbers cannot be compared across models or against later runs.

- `results/validation-report-2026-08-30.md`: the skill-effectiveness validation report (v1
  era). The manual `dsh-verify` container reproduction in its section 6 has been
  replaced by the self-contained environment — each task image is now built with the
  same steps as that section (node:24-bookworm + globally installed pnpm/dsh
  0.1.2-alpha.2).
- The v1 in-house harness of this directory (`run.mjs` + external container) has been
  removed; see git history.

## Notes for maintainers (skip if you are not changing tasks)

- Every fake plugin in a task's `environment/fixture/` has `"private": true` in its
  package.json, and its README states it is "exam material only, do not publish".
  H9-dsh-web-alpha2 and H22-dsh-data-agent-alpha2 are the exceptions: they are
  Apache-2.0/MIT upstream source snapshots and must retain their original package
  metadata. **Keep both safeguards when
  adding ordinary fixture tasks** — the point is to stop anyone from accidentally
  publishing fake plugins to npm.
- When adding a task, scaffold it with `harbor task init`, then fill in
  judge / solve.sh following the layout of the existing 65 tasks, and verify the
  reference answer scores 1.0 with `harbor run -p <task> -a oracle`.
- After adding or modifying prompts, run
  `node benchmark/scripts/validate-execution-contract.mjs` to make sure the
  authorization marker, the read-only/hands-on boundaries, and the `task.toml`
  metadata are consistent.
- When referencing upgrade cards in benchmark Markdown, use the full ID (e.g.
  `DSH-0.1.2-A1-01`, never the shorthand "A1-01"). The repo self-check verifies two
  things: that the ID really exists and that its link resolves; if you get it wrong,
  `node scripts/validate.mjs` fails outright.