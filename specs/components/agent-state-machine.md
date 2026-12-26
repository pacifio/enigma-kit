# Agent State Machine

One agent as a state diagram – every state a card, every transition a line with a count of how often the run took it, retries as loops and the current state glowing

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 87 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-state-machine.tsx` |
| Demo at | `src/gallery/demos/agent-state-machine.tsx` |
| Kernel | `layoutLayers`, `loopBack`, `elbow`, `Wire`, `formatDuration` |
| Compose from | `card`, `popover`, `badge` |
| Reference | `reference/affectui/references/items/agent-state-machine-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-state-machine-clean` with a license |

## How to build it

States as cards placed by layoutLayers, with the back edges it returns drawn over or under the row. A retry on the same state is a small loop on its corner. Counts sit on the transitions. When `current` changes along a known transition, send one light along it; if there is no such transition, move without a light and flag it, since that is a bug worth seeing.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Loops never pass through a card
- [ ] The current state is announced
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- The row from "How to build it". It reads from top to bottom instead, because the words on the transitions need room beside the wires. Ways back run on the right, ways past a level on the left.
- Tools and permissions per state. `renderDetails` takes them, the component has no words of its own for them.
- With more than one state on a level, a line around the cards can cross a wire between two levels. It never crosses a card.
- Staying in the same state is only seen through the count of that transition, because `current` doesn't change.
