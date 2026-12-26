# Delegate Board

Hand work to your agents by dragging it onto them – each agent previews its new “busy until” time, or switch to Auto and every new task goes to whoever is free first

| | |
| --- | --- |
| Family | [Boards and moving cards](../../docs/engines/board.md) |
| Order | 100 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/delegate-board.tsx` |
| Demo at | `src/gallery/demos/delegate-board.tsx` |
| Kernel | `useDrag`, `useGlide`, `formatDuration`, `useControllable`, `Announce` |
| Compose from | `card`, `switch`, `badge`, `avatar` |
| Reference | `reference/affectui/references/items/delegate-board-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/delegate-board-clean` with a license |

## How to build it

Unassigned tasks on one side, agents with their queue on the other. While a task hovers over an agent, preview its new "busy until". The keyboard path: pick a task, press a number or choose an agent from a menu. Auto hands out one task at a time to whoever is free first, slow enough to follow and to stop.

## States to design

- `mode / defaultMode`: auto, manual
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The preview equals what happens on drop
- [ ] Auto can be stopped mid-way without losing tasks
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter: Picks up the focused task; Enter again hands it to the highlighted agent
- ↑ / ↓: Chooses the agent while a task is picked up
- 1–9: Hands the focused task to that agent at once (the numbers show next to the names)
- Esc: Puts a picked-up task back

## Open

- What a handoff costs (`rate` and `formatCost` in the reference) isn't shown. The time is what the spec asks for, and two numbers per agent would compete.
- No `suggestion` prop. Auto shows the same preview for a second before it acts.
- The order inside a queue is the order of `tasks`; it can't be dragged. The board moves cards between columns only, places within a column are for Task Board to add (`useBoard` has no index yet).
- While dragging, the page doesn't scroll by itself at its edges. On a phone the list behind the grip reaches every agent.
