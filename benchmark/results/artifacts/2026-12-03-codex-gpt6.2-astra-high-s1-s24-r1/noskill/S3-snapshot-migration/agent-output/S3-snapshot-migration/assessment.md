# Browser pet migration assessment · 0.1.1-rc.1 → 0.1.2-alpha.2

The pet has four snapshot selectors, all in `src/client/Pet.tsx`. The working and thinking frames depend on two of them. The other two selectors still execute when the component renders, even though their results currently feed only `void` expressions. A missing collection can therefore break the entire header pet.

| Source | Current contract | Required behavior on the target host |
| --- | --- | --- |
| `Pet.tsx:8,13–14,20` | The helper explicitly imports `ConversationSnapshot`. It scans `snapshot.partial?.blocks` for a block with `kind === 'reasoning'`. A missing partial yields false. | Type the selector from the new session hook or its documented snapshot export. Read the current streaming assistant content and test for reasoning. Reading committed reasoning from an earlier turn would leave the pet thinking after streaming stops. |
| `Pet.tsx:18–19,26` | `useSession(s => s.running)` selects the old top-level run flag. | Select the session's current run status. If the compatibility view retains a boolean `running`, the original selector body works against that view. A missing property in untyped JavaScript silently yields undefined. |
| `Pet.tsx:21,29–30` | `s.runningCalls.length > 0` assumes an array of calls currently in flight. | Select whether any tool call is active. Completed and historical calls must be excluded. The original predicate can run against a projection only if it returns an array of active calls. Without that property the current selector throws on `.length`. |
| `Pet.tsx:22–23,27` | `s.turnEnds[s.turnEnds.length - 1]?.reason` assumes an ordered turn-end array. Optional chaining protects the missing last element only. | Read the most recent completed turn's end reason from the target's turn history. Preserve undefined for an empty history and skip an ongoing turn. If the projection omits turn ends, this selector must switch on the first rollout. |

In `Pet.tsx:28–31`, tool activity takes precedence over reasoning. The fixture does not actually render a celebration frame or inspect the selected reason. Preserve the current observable behavior when replacing the selectors. Adding empty-array fallbacks for removed collections would hide a migration failure and make the pet report idle during active calls.

## Compatibility cutover and evidence limits

The three current-state reads (run flag, partial assistant content and active calls) are candidates for staging through a compatibility projection. The turn-end reason requires historical information. A projection containing only current state cannot recover that reason once the turn has ended. Prioritize the historical read for direct migration and verify each projected field before relying on it. This grouping describes the data each selector needs. The fixture does not establish which fields the shipped projection actually exports.

Also check the host-facing contracts surrounding these reads: the slot props and locale type imports in `Pet.tsx:7,10,18`, the client context and module augmentations in `src/client/index.ts:6–18`, service injection and registration in `index.ts:29,35–43`, and client dependencies in `package.json:6–9`. The source shows their old spelling. It does not demonstrate that these contracts changed. The locale dictionaries and Cordis insertion entry contain no snapshot reads.

The six supplied files contain the old plugin only. They include no target runtime declarations, projection definition, migration cards, or target example. The exact new property paths, projection invocation, and full upgrade-card numbers cannot be verified within the authorized material. To finish the mapping, match the four rows against the alpha.2 session selector type, compatibility projector return type and versioned upgrade-card index. Treat the behavior column as acceptance criteria rather than a drop-in implementation.

The fixture was inspected read-only. No installation, migration or execution of the plugin was performed.
