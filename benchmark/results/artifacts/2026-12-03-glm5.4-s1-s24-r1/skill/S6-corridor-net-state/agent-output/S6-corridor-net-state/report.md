# S6 · Corridor net-state judgment · `SessionEvent.ignorable` defense code (read-only migration report)

- Mode: A/C read-only inspection (no fixture file modified; no build/install/network).
- Fixture: `dsh-events-bench` 0.1.0 (`private: true`, test material only), file under review `fixture/src/events.ts` (8 lines).
- Written-for host: `dsh-v0.1.2-alpha.1`. Target host: **`dsh-v0.1.2-alpha.2`**.
- Skill material used: `skills/plugin-upgrade/SKILL.md` + references (list at the end).

## 1. Verdict: DELETE the defense code (lines 3–6 of `events.ts`)

`fixture/src/events.ts:6` executes `delete (event as any).ignorable` before `session.append(event)`; the comment on lines 3–5 claims that alpha.1 removed `SessionEvent.ignorable` (cites DSH-0.1.2-A1-02), that readers reject events that keep the marker, and that the deletion must be retained when migrating to alpha.2.

The citation is real but the conclusion is stale. The corridor net state for alpha.2 is the opposite of alpha.1:

| Corridor edge | Card | State of `SessionEvent.ignorable` | Producer duty |
|---|---|---|---|
| rc.2 → alpha.1 | DSH-0.1.2-A1-02 (`references/v0.1.2-alpha.1.md:112-121`, type **breaking**) | Marker temporarily **removed**; alpha.1 cannot retain `ignorable: true` on external informational events, so first-party readers treat unknown persisted events as required and reject the reload. | "required-if-target-is-alpha.1": stop writing the unknown event, or move to public event vocabulary. Do **not** whitelist unknown events. The card explicitly says: if the final target is alpha.2+, read A2-01 and compute the net state; "do not delete the producer marker and then restore it". |
| alpha.1 → alpha.2 | DSH-0.1.2-A2-01 (`references/v0.1.2-alpha.2.md:34-43`, type **fix**, revert of A1-02) | Retention semantics **restored** across envelope / persistence / reload / transport. Unknown events **with** `ignorable: true` are loadable and remain in loaded events; unknown events **without** the marker stay required-on-read (fail closed). | Producers write `ignorable: true` for informational events only. The card names the exact failure of the fixture pattern: "old adapters that keep dropping the marker will make first-party readers reject Sessions containing unknown events." |

Net state at alpha.2 = pre-alpha.1 semantics restored. The skill's rule for revert-style corridors (`references/rollup-0.1.2.md:52-55`; `references/README.md:7-10`) is to fold the corridor into its net state before editing: "if the final target restores that semantics, defensive code in old-version adaptations should be removed rather than kept." A1-02 was never an instruction to delete markers; even on alpha.1 the sanctioned recipe was to stop writing the event. So the defense is wrong for alpha.1 *and* wrong for alpha.2 — it is a no-op that became a trap once the comment labelled it load-bearing.

Corollary for the real fixture: the deletion is also dead code *today*. Line 2 builds the literal `{ type, payload }` with no `ignorable` key, so line 6 deletes nothing on either host. Its only effect is the misleading comment, which would lead a maintainer to add a marker-less event on alpha.2 and then (wrongly) strip the marker if someone later tried to set it.

## 2. Correct producer semantics at alpha.2, and what an ordinary plugin should do

### 2.1 Envelope semantics (what the host does)

- `ignorable: true` is an **omission-safety marker on the event envelope**, not a consumer-side filter. Marked unknown events survive persistence/reload/transport and stay in the loaded event list; an old reader may skip their *semantics* but must not drop the event.
- Absence of the marker means **required**: a reader that does not know the type refuses the log (fail closed). Only structural format changes bump `SESSION_FORMAT_VERSION`; this is per-event tolerance (AGENTS.md, "Typed events use declaration merging").
- JSONL, SQLite, API transports and the generated catalog must preserve the field byte-for-byte; nothing in the chain may strip or synthesize it.
- The marker is for **informational** events only. Model-visible input must stay reconstructable from the log ("Model-visible ⟺ logged"), so anything a reader must interpret to rebuild the Session must not be marked ignorable.

### 2.2 Public write surface (what a plugin can actually do)

DSH-0.1.2-A2-01 and the API ledger (`references/api-migration-0.1.2-alpha.2.md:411-449`, API-05) both state that alpha.2 restores the *retention* semantics only. The public live `Session.append(...)` still accepts only `type`, `data` and a `SurfaceIntent` (the latter for surface events only) — **there is no `ignorable` parameter on the public API**. Consequences:

1. A plain `session.append('third-party/informational', payload)` live-appends and persists, but the persisted record carries no marker → on the next **cold load** the first-party reader throws `SessionFormatUnsupportedError` and refuses the whole Session. This is a silent write / loud read that a live smoke cannot catch.
2. Therefore an ordinary plugin going through `Session.append(...)` **cannot** produce a safe third-party persistent event on alpha.2. It must not fake the field via `as any` casts, thawing frozen envelopes, or hand-editing JSONL (API-05 §"The dangerous legacy pattern"). Note the fixture already does `session: any` / `as any` — the casts hide exactly the type error that would otherwise reveal the gap.
3. Correct options for an ordinary plugin on alpha.2:
   - persist plugin state in a **plugin-owned store keyed by Session id** (sidecar file/DB), not in the Session log;
   - reuse an existing known event only when its semantics are genuinely identical (never disguise plugin state as a core or model-visible event);
   - if the plugin owns a persistence/transport seam (manual envelope, seed, or test harness), write `ignorable: true` there and preserve it end-to-end, and keep failing closed on unmarked unknown events;
   - treat "append with an omission-safety marker" as a **capability gap** and re-evaluate only once upstream ships a formal mechanism (e.g. `append(..., { ignorable: true })`). Registering the event name via `declare module ... SessionEventMap` is not enough.
4. The fixture's `session.append(event)` passes a whole envelope object. Whether alpha.2 `append` accepts an object argument at all is **unconfirmed** from the fixture (no DSH dependency is declared in `package.json`, so there is nothing to typecheck against); per the ledger the public signature is `(type, data, intent?)`, so this call shape is itself suspect and should be verified against the installed alpha.2 `@deepseek-ai/dsh-session` types before any rewrite.

### 2.3 Proposed post-migration shape (plan only, not applied)

```ts
// Option A (recommended for an ordinary plugin): do not persist through the Session log.
export function recordExternalEvent(store: PluginStateStore, sessionId: SessionId, payload: Info): void {
  store.append(sessionId, { kind: 'third-party/informational', payload })
}

// Option B (only if the plugin owns an envelope/persistence seam): keep the marker, never delete it.
const event = { type: 'third-party/informational', payload, ignorable: true as const }
```

Regardless of option, lines 3–6 of the fixture go away; no version of this code should `delete ignorable`.

## 3. Evidence log (what was checked, and what was not)

| Claim | Evidence | Status |
|---|---|---|
| alpha.1 removed the marker; unknown unmarked events rejected on reload | DSH-0.1.2-A1-02, `v0.1.2-alpha.1.md:112-121` | confirmed (skill card) |
| alpha.2 restores retention semantics; adapters that keep dropping the marker cause rejection | DSH-0.1.2-A2-01, `v0.1.2-alpha.2.md:34-43` ("revert of DSH-0.1.2-A1-02") | confirmed (skill card) |
| Corridor rule: remove defensive code when the final target restores the semantics | `rollup-0.1.2.md:52-55`, `README.md:7-10` | confirmed (skill reference) |
| Public `Session.append(...)` has no `ignorable` parameter on alpha.2; cold-load refusal for unmarked unknown events | A2-01 recipe + API-05, `api-migration-0.1.2-alpha.2.md:411-449` | confirmed (skill ledger); **not** reproduced against a real alpha.2 host (no install allowed) |
| Fixture literal has no `ignorable` key, so `delete` is a runtime no-op | `fixture/src/events.ts:2,6` | confirmed (source read) |
| Fixture comment cites A1-02 correctly but draws the wrong alpha.2 conclusion | `fixture/src/events.ts:3-5` vs A2-01 | confirmed |
| Whether alpha.2 `append` accepts an envelope object (`session.append(event)`) | fixture is `any`-typed; ledger shows `(type, data, intent?)` | **unconfirmed** — needs the installed alpha.2 `dsh-session` `.d.ts` |
| Exact alpha.2 `SessionEvent` type text, `SessionFormatUnsupportedError` source, coordinator guard | upstream URLs cited by API-05; not fetched (no network) | **unconfirmed** by first-hand source; relied on the skill ledger |
| Alpha.2 SQLite provider only accepts schema 20 (mentioned in A2-01) | not relevant to this fixture (no persistence provider configured) | not applicable |

## 4. Pre-flight touchpoint scan

- Hit: **#2 events / persistent events** (`pre-flight.md:108-118`) — role: producer of an unknown third-party persistent event. Cards A1-02 → A2-01 (and API-05).
- No hits: #1 source patches, #3 services/Remote, #4 host filesystem, #5 UI/commands/tools, #6 custom channels, #7 subprocess — fixture has no other code, deps, or composition files.

## 5. Report sections per skill format

- **pre-existing**: not collected (read-only mode; fixture declares no DSH dependency and has no build/test scripts).
- **Completed**: analysis only. Files reviewed: `fixture/src/events.ts`. Cards applied: DSH-0.1.2-A1-02, DSH-0.1.2-A2-01, API-05. Decision: delete lines 3–6; do not persist third-party state through `Session.append` on alpha.2.
- **Skipped**: all other corridor cards (non-hits, see §4).
- **Pending/residual risk**: the fixture calls `append` with an envelope object and relies on `any`; verify against the installed alpha.2 types before rewriting. Historical Session logs written while this pattern ran contain unmarked unknown events and will be refused on cold load by alpha.2 — those logs are not recoverable by host code; export or archive them with an older build if they matter (unconfirmed whether any such logs exist).
- **Rollback**: nothing changed; no rollback needed. The fixture must remain byte-identical to git HEAD for grading.
- **Recommendations**: (1) drop the `any` typing and declare `@deepseek-ai/dsh-session` as a dependency so the `append` signature is type-checked; (2) move plugin state to a plugin-owned store keyed by Session id; (3) track the upstream "supported `append(..., { ignorable })`" capability before reintroducing any third-party Session event; (4) if a persistence/transport seam is owned, add tests for "unmarked unknown event → refused" and "marked unknown event → loaded and retained".

## 6. Skill files actually read

- `skills/plugin-upgrade/SKILL.md`
- `skills/plugin-upgrade/references/README.md` (corridor index, lines 1–41 and the `ignorable` note at line 25)
- `skills/plugin-upgrade/references/v0.1.1-rc.1.md` (grep only — no `ignorable` mention)
- `skills/plugin-upgrade/references/v0.1.1-rc.2.md` (grep only — no `ignorable` mention)
- `skills/plugin-upgrade/references/v0.1.2-alpha.1.md` (DSH-0.1.2-A1-02, lines 108–126)
- `skills/plugin-upgrade/references/v0.1.2-alpha.2.md` (lines 1–48, DSH-0.1.2-A2-01)
- `skills/plugin-upgrade/references/api-migration-0.1.2-alpha.2.md` (header 1–30; API-05 lines 411–449; report structure 669–702)
- `skills/plugin-upgrade/references/rollup-0.1.2.md` (lines 36–60)
- `skills/plugin-upgrade/references/pre-flight.md` (lines 104–120)
- `skills/plugin-upgrade/references/precision-checklist.md` (grep only — no `ignorable` mention)

Fixture files read (read-only): `fixture/README.md`, `fixture/package.json`, `fixture/src/events.ts`.
