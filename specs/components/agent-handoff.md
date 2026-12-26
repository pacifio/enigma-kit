# Agent Handoff

A task passed from agent to agent like a relay – at every handoff what went along to the next one, and what got lost on the way

| | |
| --- | --- |
| Family | [Boards and moving cards](../../docs/engines/board.md) |
| Order | 98 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-handoff.tsx` |
| Demo at | `src/gallery/demos/agent-handoff.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `Wire`, `useDrag` |
| Compose from | `card`, `badge`, `popover` |
| Reference | `reference/affectui/references/items/agent-handoff-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-handoff-clean` with a license |

## How to build it

Agents as columns, and between two columns the cards of what was passed on. The reason to build this is the lost list: whatever did not make it across is shown on the card, struck through, with a way to add it back. Dropping a card on another agent reassigns the task; offer the same through a menu on the card.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Nothing lost reads as "Everything arrived", not as an empty line
- [ ] Reassigning by keyboard works
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the waiting tasks, the agents (while a task is picked up) and the handed-over items
- Enter / Space: Opens a card or an agent's task; with a card picked up, gives it to the focused agent; on a lost item: shows why, and Add back

## Open

- Tasks that nobody has started yet (`tasks` in the reference) have no place here. The spec only asks for what was passed on; handing out new work is what Delegate Board does.
- A row wider than its place scrolls sideways, but not by itself while a card is dragged to its edge. The grip's list and the arrow keys reach every agent.
