# Agent Task Queue

The jobs waiting for one agent as a stack of cards – what it is on, what comes next and how long each takes, opening into a list you can reorder

| | |
| --- | --- |
| Family | [Card decks](../../docs/engines/deck.md) |
| Order | 96 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/agent-task-queue.tsx` |
| Demo at | `src/gallery/demos/agent-task-queue.tsx` |
| Kernel | `useGlide`, `useDrag`, `formatDuration`, `useControllable` |
| Compose from | `card`, `button`, `badge` |
| Reference | `reference/affectui/references/items/agent-task-queue-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-task-queue-clean` with a license |

## How to build it

A stack that opens into a list: same cards, two sets of positions. The front card shows progress; the list lets you reorder, run next and remove. While someone points at the open list, hold the queue so the item under the pointer can't start. The footer counts what is done today.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Opening moves cards, never re-creates them
- [ ] Reorder has a keyboard path
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- What a waiting job is about (`text`) is not shown in the list, only its title, time and tool calls. Two lines more per card would double the list. It shows once the agent is on the job.
- A drag does not scroll the page at the edge of the window. The arrow keys and Run next reach every place.
