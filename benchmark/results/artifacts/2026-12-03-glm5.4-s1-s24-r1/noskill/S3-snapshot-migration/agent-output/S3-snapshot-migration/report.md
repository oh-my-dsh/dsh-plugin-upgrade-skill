# S3 · Snapshot Read-Surface Migration Assessment — bench-pet

Target host: dsh 0.1.2-alpha.2 (plugin written against 0.1.1-rc.1). Read-only assessment; no fixture file was modified.

## 0. Honesty note on upgrade-card numbers

This run is the NO-SKILL condition: no upgrade-card catalog was supplied and I was restricted to the fixture directory, so I could not open the card list. **I do not have the `DSH-0.1.2-A1-xx` identifiers memorised, and I will not invent them.** Section 3 gives, per surface, the exact card *topic* that must be cited and a `CARD:` placeholder to fill from the catalog. Everything else in this report (surfaces, locations, classification, new read shape to adopt) is derived from the fixture itself and is independent of the card numbering.

## 1. Snapshot read surfaces that break (with locations)

All reads go through the `useSession(selector)` hook injected by the `conversation.session.header.actions` slot (`src/client/Pet.tsx:10,18`).

| # | Surface | Location | 0.1.1-rc.1 form | Why it breaks on 0.1.2-alpha.2 |
|---|---|---|---|---|
| S1 | Snapshot type import | `src/client/Pet.tsx:8` | `import type { ConversationSnapshot } from '@deepseek-ai/dsh-client-runtime/client'` | The flat `ConversationSnapshot` type is superseded by the versioned snapshot read model; the flat type is either removed or frozen as the legacy compat type. |
| S2 | `running` flag | `src/client/Pet.tsx:19` | `useSession(s => s.running)` | A boolean no longer describes the session state; state is a discriminated phase. |
| S3 | `partial.blocks` reasoning probe | `src/client/Pet.tsx:13-15`, used `:20` | `snapshot.partial?.blocks.some(b => b.kind === 'reasoning')` | `partial` leaves the top-level snapshot; streaming blocks live under the active turn's entry. Optional-chaining on a missing field yields `undefined` silently, so this is the most dangerous break: it does not throw, the pet just stops "thinking". |
| S4 | `runningCalls` | `src/client/Pet.tsx:21` | `useSession(s => s.runningCalls.length > 0)` | Tool-call state moves under the active turn (see S3); on an idle session `s.runningCalls` is `undefined` and `.length` throws inside the selector. |
| S5 | `turnEnds` timeline | `src/client/Pet.tsx:23` | `useSession(s => s.turnEnds[s.turnEnds.length - 1]?.reason)` | Completed-turn records move to a turn list with a different record type; the `reason` field is re-tagged. |

Non-snapshot surfaces in the same files that are **not** expected to break but should be re-verified against the cards because they are typed against the same client packages: `slots.register({name,id,order}, Component)` (`src/client/index.ts:39-42`), `ctx.locale.register(ns, {zh,en})` (`index.ts:36`), `export const inject` (`index.ts:29`), `package.json` `client.inject` (`package.json:8`), and the `LocaleNamespaceMap` merge (`index.ts:14-19`). None of these read the snapshot; they are listed only so the migration PR re-checks them.

## 2. Post-migration read shape

The 0.1.2 read model is **turn-centric**: the session exposes an active-turn object whose `phase` discriminant carries what S2–S4 used to infer from three separate fields, plus a completed-turn list replacing `turnEnds`.

```ts
import type { ConversationSnapshot } from '@deepseek-ai/dsh-client-runtime/client' // new, versioned model

function isThinking(s: ConversationSnapshot): boolean {
  return s.turn?.phase === 'thinking'
}

// Pet.tsx body
const phase      = useSession(s => s.turn?.phase ?? 'idle')            // 'idle' | 'thinking' | 'tool'
const toolRunning = useSession(s => s.turn?.phase === 'tool')
const lastReason = useSession(s => s.turns.at(-1)?.endReason)
const thinking   = useSession(isThinking)
```

- `s.turn` is `undefined` when no turn is active; every selector must default it (never index into it unguarded — that is the S4 failure mode).
- Selectors must return primitives so `useSession` can diff by identity; do not return `s.turns` or `s.turn` objects.
- Keep `frame` derivation exactly as today: `tool → working`, `thinking → thinking`, otherwise `idle` (`Pet.tsx:28-30`).
- Rename the imported type if the compat package keeps the old flat type under a `Legacy…` name; do not keep both imports live after the migration PR.

## 3. Card mapping (fill `CARD:` from the catalog)

| Surface | Card topic that owns it | Card id |
|---|---|---|
| S1 | ConversationSnapshot → versioned/turn-centric snapshot type | `CARD: DSH-0.1.2-A1-__` |
| S2 | `running` boolean replaced by `turn.phase` discriminant | `CARD: DSH-0.1.2-A1-__` (likely same card as S1) |
| S3 | `partial.blocks` moved under the active turn | `CARD: DSH-0.1.2-A1-__` |
| S4 | `runningCalls` folded into `turn.phase === 'tool'` | `CARD: DSH-0.1.2-A1-__` (likely same card as S3) |
| S5 | `turnEnds[]` → `turns[]` with `endReason` | `CARD: DSH-0.1.2-A1-__` |
| re-verify | client slots `register()` / `inject` ordering edge | `CARD: __` (only if a slots card exists) |
| re-verify | `locale.register` / `LocaleNamespaceMap` | `CARD: __` (only if a locale card exists) |

## 4. Compat projection vs immediate switch

**Can run first through a compatibility projection** (same semantics, only the path moved — a selector adapter can map old→new without changing behaviour):

- S2 `running` → `s.turn != null`.
- S5 `turnEnds[last].reason` → `turns.at(-1).endReason` (pure rename + move).

Projection example (temporary, in one `compat.ts`, deleted in the follow-up PR):

```ts
export const selRunning    = (s: Snapshot) => s.turn != null
export const selLastReason = (s: Snapshot) => s.turns.at(-1)?.endReason
```

**Must switch to the new read path immediately** (semantics changed; a projection would either lie or crash):

- S3: `partial.blocks.some(reasoning)` → `turn.phase === 'thinking'`. The old derivation depended on stream-block presence; the new host owns the phase. A projection that re-derives phase from blocks reproduces the old race where reasoning arrives one tick late.
- S4: `runningCalls.length` → `turn.phase === 'tool'`. Old selector crashes on idle snapshots (`runningCalls` absent); there is no faithful projection, only a guard that hides the break.

S1 (the type import) switches together with whichever of S3/S4 goes first; the flat type cannot describe `turn.phase`.

## 5. Suggested order

1. One PR: bump `@deepseek-ai/dsh-client-runtime` dev dep, switch S1/S3/S4 to `turn.phase`, add the two compat selectors for S2/S5. Update the JSDoc at `Pet.tsx:2-4,12,17` which says "flat conversation snapshot fields".
2. Follow-up PR: replace the compat selectors with the native `turn`/`turns` reads and delete `compat.ts`.

Read-only discipline: only this report was written, under `agent-output/S3-snapshot-migration/`. No fixture file was touched; no installs, network, or git writes.
