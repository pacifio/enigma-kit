# Agent Board

Every agent you run, the projects they work on and what comes out of it on one board – a line for who worked where, and sign-offs waiting for you in red

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 83 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-board.tsx` |
| Demo at | `src/gallery/demos/agent-board.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `WireLayer`, `Wire`, `useRoving` |
| Compose from | `card`, `badge` |
| Reference | `reference/affectui/references/items/agent-board-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-board-clean` with a license |

## How to build it

Three fixed rows of cards (agents, projects, outcomes) with optional rows above and below. Positions come from CSS grid; only the wires need measuring. One wire per agent-project pair, however many updates it had, with the count on the card instead of thicker lines. Highlighting is a set computed once per hover: the card, its wires, and the cards at their other ends. A project that waits for sign-off is the only colored card.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Tracing works from the keyboard: focus does what hover does
- [ ] With 12 agents the row scrolls sideways and the wires follow
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- A sign-off is orange, not red. In this kit orange says "needs you" and red says "failed"; an agent that failed can stand on the same board.
- No `highlight` and `onHighlight` to steer the tracing from outside, and no strip of activity bars on the cards.
- Tracing goes one step, from a card to its neighbors, not on to what an agent's work turned into at the other end of the board.
- With twelve agents that all work on everything, the wires between two rows are a thick bundle. It only becomes readable by pointing at a card.
