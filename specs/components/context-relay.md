# Context Relay

An agent working through its task queue until its context window runs full, then handing the rest to a fresh instance with a short handoff note

| | |
| --- | --- |
| Family | [Boards and moving cards](../../docs/engines/board.md) |
| Order | 143 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/context-relay.tsx` |
| Demo at | `src/gallery/demos/context-relay.tsx` |
| Kernel | `useGlide`, `useNodeBoxes`, `elbow`, `Wire`, `formatPercent` |
| Compose from | `card`, `badge` |
| Reference | `reference/affectui/references/items/context-relay-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/context-relay-clean` with a license |

## How to build it

An agent works until its window is nearly full and hands the rest to a fresh one. Instances are columns; each has a fill bar with the handover mark on it. On handover the remaining tasks glide over and a note lands on top of the new column. Keep an empty slot for the next instance so the layout doesn't jump.

## States to design

- `status`: working, handing-off, retired, idle, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The note says what the old instance knew, in one line
- [ ] Finished tasks stay with the instance that did them
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- The glide of the tasks and the drop of the note are the whole handover: the bar of the new instance starts at its size and doesn't fill up from nothing.
- No drag and drop between instances. Who works on what is decided outside; `passOn` gives the tasks after a handover.
- `source` and `tags` of the reference became one line, `detail`.
- One under the other (below 560px) the wire is a plain line without the light that runs along it.
- Tasks aren't linked to anything: there is no `onOpen` for a task.
