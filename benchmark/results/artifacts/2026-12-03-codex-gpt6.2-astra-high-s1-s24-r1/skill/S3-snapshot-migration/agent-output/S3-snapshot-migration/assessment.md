# Pixel pet on DSH 0.1.2-alpha.2

The pet needs two reactive inputs. Read session lifecycle through `useSession` and conversation content through the chat view. Fix client discovery and header-slot registration in the same migration so that the new selectors actually mount.

This assessment covers `@demo/dsh-bench-pet` version `0.1.0`, a Web Client plugin. The host corridor is `0.1.1-rc.1 → 0.1.1-rc.2 → 0.1.2-alpha.1 → 0.1.2-alpha.2`. The relevant split and package removal occurred at alpha.1 and still apply at alpha.2. Paths below are relative to the supplied fixture.

## Snapshot reads

**DSH-0.1.2-A1-03** covers the view split. **DSH-0.1.2-A1-25** also applies to the removed type import at `src/client/Pet.tsx:8` and the `ConversationSnapshot` parameter at line 13. Importing this type from the deleted runtime fails module resolution. Make the selector use the inferred chat/conversation hook type. If an explicit chat type is needed, use `import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'`. A conversation snapshot contains the view map. A chat snapshot is the selected view itself.

| Source | Old read and failure on the new surface | Target read |
|---|---|---|
| `src/client/Pet.tsx:18–19` | The old component uses one session hook for everything. Its `s.running` is lifecycle state and there is no `chat.legacy.running`. | Keep the session seat from the slot props and select `useSession(s => s?.running ?? false)` immediately. |
| `src/client/Pet.tsx:13–14,20` | `useSession(isThinking)` inspects `snapshot.partial?.blocks` on the wrong snapshot. An absent field silently yields an idle pet during reasoning. | Read `chat?.legacy.partial?.blocks.some(block => block.kind === 'reasoning') ?? false`. Keep the block-kind predicate. |
| `src/client/Pet.tsx:21` | `useSession(s => s.runningCalls.length > 0)` can throw when the field is absent. | Read `(chat?.legacy.runningCalls.length ?? 0) > 0`. Preserve the working frame's precedence over reasoning at line 29. |
| `src/client/Pet.tsx:22–23` | Indexing `s.turnEnds` fails on the lifecycle snapshot. | Stage through `const ends = chat?.legacy.turnEnds`, then `ends?.[ends.length - 1]?.reason`. For the native read, use `chat?.timeline` and select the last completed turn’s end reason. An empty or in-progress timeline has no such reason. |

At `src/client/Pet.tsx:7,10,18`, keep the slot-specific `PropsRuntime<'conversation.session.header.actions'> & PropsLocale<'pet'>` and obtain both `useSession` and `useConversation` from those augmented props. For example, inside the component:

```tsx
const running = useSession(s => s?.running ?? false)
const chat = useConversation(s => s?.views.get('chat'))
const thinking = chat?.legacy.partial?.blocks.some(b => b.kind === 'reasoning') ?? false
const toolRunning = (chat?.legacy.runningCalls.length ?? 0) > 0
const ends = chat?.legacy.turnEnds
const lastTurnEnd = ends?.[ends.length - 1]?.reason
```

The alpha.2 chat hook also selects the chat snapshot directly via `useChat(chat => …)` on the chat-enabled context. Omit the view lookup when using that hook. The compatibility projection supports **partial, runningCalls, turnEnds, and nodes**. This pet reads the first three. It has no nodes call site. An alpha.2 consumer of native nodes iterates `chat.order` and calls `chat.nodes.get(id)` for each ID. The projection lets the pet restore its content reads first and migrate them individually, including turn-end detection to the timeline. Session lifecycle must use its own hook from day one.

## Client activation and types

| Source | Finding and migration | Upgrade card |
|---|---|---|
| `src/client/index.ts:6,35,38` | Replace the deleted runtime import with `import type { Context as ClientContext } from '@deepseek-ai/cordis'`. Use that type for `apply`. The slot callback below no longer needs the old scoped-context annotation. | DSH-0.1.2-A1-25 |
| `src/client/index.ts:8–10,25–29,38–43` | A ready Cordis service called `conversation` does not establish that this particular header slot has been declared. Eager registration can throw or leave the pet missing. Wait on the actual slot using the registration below. Remove the conversation-service ordering dependency from the outer inject if that is its sole use, keeping `export const inject = ['slots', 'locale']`. Import the renderer’s Context augmentation via `import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'`. Bring in the header/chat slot augmentation from `@deepseek-ai/dsh-client-ui-chat/client` and the session-controller declaration when consuming its hook. Retain locale's augmentation. | DSH-0.1.2-A1-03 (slot/view split, concrete recipe in skill example 06), DSH-0.1.2-A1-25 (type ownership) |
| `package.json:6–9` | The fixture literally places `client` at the top level. Use `dsh.client.platform = "web"` and `dsh.client.inject` in the real manifest for discovery. Remove the deleted `"dsh-client-runtime"` module edge or the client may never activate. Keep the real module providers for the selected surface, including locale and the chat/header provider (`dsh-client-ui-chat` in the skill's pet example). Keep `dsh-client-ui-conversation` where required by the actual target composition. Check provider names against the target boot graph. Declare the directly consumed type owners as direct peer/dev dependencies using the target DSH cohort. The renderer type import alone does not require an additional runtime module edge. | DSH-0.1.2-A1-25. The envelope/discovery requirement already applied at baseline under DSH-0.1.1-R1-02 and DSH-0.1.1-R1-03. |

```ts
const name = 'conversation.session.header.actions' as const
ctx.slots.inject(name, () => ctx.slots.register(
  { name, id: 'pet', order: 10 },
  Pet,
))
```

Keep the plugin-owned locale augmentation at `src/client/index.ts:14–19`, both dictionaries in `src/client/locales.ts:1–4`, and scoped registration at `src/client/index.ts:36`. The assembly row already names `@demo/dsh-bench-pet` at `cordis.patch.yml:3`, matching `package.json:2`. Its row ID and the component registration ID serve different purposes. There is no bundle banner here to inspect for the separate DSH-0.1.2-A1-26 package-registration check.

## Verification status

This was a read-only source review. The fixture labels itself non-runnable. No build, install, mount, migration, or behavior test ran. No fixture rollback is needed. After implementation in the full plugin, typecheck with the target declarations, cold-boot the Web profile, verify the advertised client registers under its package name, and confirm the header mounts even if the slot declaration arrives late. Exercise an empty session, streaming reasoning, simultaneous reasoning and tool activity, run/stop, a completed turn, and session switching.

The fixture discards `running` and `lastTurnEnd` at `Pet.tsx:26–27`, and mutates a ref in an effect at lines 28–31. A ref write alone does not trigger a render. Test the selectors independently of visual frame updates. The comment about celebration does not establish an implemented celebration frame.

Local evidence: supplied plugin-upgrade skill, references `v0.1.2-alpha.1.md` (DSH-0.1.2-A1-03 and DSH-0.1.2-A1-25), `api-migration-0.1.2-alpha.2.md` (API-10), `precision-checklist.md`, and `examples/06-real-world-batch-migration.en.md` (pet registration and two-hook migration).
