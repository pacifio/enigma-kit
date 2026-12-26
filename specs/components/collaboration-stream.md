# Collaboration Stream

What agents actually say to each other – a quiet chat showing who each message is from and for, handoffs and questions for you tagged, files as chips and a composer with @

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 55 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/collaboration-stream.tsx` |
| Demo at | `src/gallery/demos/collaboration-stream.tsx` |
| Kernel | `useWordStream`, `AgentMark`, `formatAgo`, `useRoving`, `useFollow` |
| Compose from | `text-area`, `badge`, `popover`, `avatar` |
| Reference | `reference/affectui/references/items/collaboration-stream-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/collaboration-stream-clean` with a license |

## How to build it

What agents say to each other, as a chat. Every message shows from and to; that pair is the difference to a normal chat. Handoffs and questions to you carry a tag, starting an agent is a quiet system line. Follow new messages with useFollow, only while the reader is at the bottom, otherwise show "3 new". Selecting an agent fades the others and keeps the layout.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Reading older messages is never interrupted
- [ ] @ in the composer picks an agent by keyboard
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: The tabs are one stop, the stream another; then the focused message's Reply and chips, then the composer
- ArrowLeft / ArrowRight: Moves between the agent tabs; Home and End jump to the first and the last
- ArrowUp / ArrowDown: Moves between the messages; Home and End jump to the first and the last
- Enter / Space: Picks the focused message and opens its details, or lets it go
- Esc: Lets go of the picked message or agent; in the composer it drops the reply, in the preview it closes it
- @: In the composer: opens the agents – type to filter, arrows to move, Enter or Tab to name one; the @ button opens the same list without typing anything, a second click closes it
- Enter: In the composer: sends – Shift+Enter starts a new line

## Open

- The composer is `chat-composer`, so @, Enter, Shift+Enter and failed sending behave as they do there. It has no @ button and shows a named agent as text, not as a pill.
- A file opens through `onOpenFile`; there is no preview window. `file-preview` can take that.
- A `Reply` on every message isn't always in sight: it is in the details of a picked one, and always on a question for you.
- Somebody who reads right at the end is moved by the next message, like in any chat. Rows aren't held back while the pointer is on them, as the activity log does.
- Agent logos and names with logos in the text are left out.
