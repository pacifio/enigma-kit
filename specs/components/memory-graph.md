# Memory Graph

An agent in the middle with what it remembers and the tools it can reach in a ring around it – every memory a card with its source, a light running to each tool it uses

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 132 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/memory-graph.tsx` |
| Demo at | `src/gallery/demos/memory-graph.tsx` |
| Kernel | `ring`, `curve`, `Wire`, `useSize`, `useGlide` |
| Compose from | `card`, `switch`, `popover`, `badge` |
| Reference | `reference/affectui/references/items/memory-graph-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/memory-graph-clean` with a license |

## How to build it

The agent in the middle, memories on one half of a ring, tools on the other. Show six per side and count the rest. A memory names its source; one that replaces another links to it and the old one steps back. Below 640px drop the ring for two lists. Switching a tool off fades its card and its line.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Every memory can be traced to where it came from
- [ ] The lists carry the same information as the ring
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Three stops: the memories, the agent, the tools
- ↑ / ↓: Walk a side top to bottom
- Home / End: The first, the last card on a side
- ← / →: Cross from a side to the agent and on to the other side
- Enter / Space: Open a card's details, or Add on the agent
- Esc: Close the details or Add – focus goes back to the card

## Open

- **Adding.** The reference adds tools from a catalog and memories from a dropped file. Both need a dialog of their own, and nothing in the spec asks for it.
- **`related` memories and the gradient floor.** Only a replaced memory is joined to another one. The floor is decoration.
- **Long memories on the ring** are cut to one line. The whole text is in the details and in the narrow list.
