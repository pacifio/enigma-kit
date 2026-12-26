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

### Version 2

- **The projects tell the story.** Each has a box with the last word and who said it, a strip with one bar for each of its last 14 updates, and the marks of who was there. A question takes the place of the last word: "Writer asks". Agents are only a name, a state and a count.
- **Wires have the color of their agent** and turn in a lane of their own (`color` and `bend` on the kernel's `WireLink`). A wire from a project to an output has a color only if one agent made all of it. Waiting stays orange, traced stays blue.
- **Tracing goes through the whole board**: from a card along its own updates to both ends (`boardTrace`), not to everything its neighbors did. All other cards step back.
- **`highlight` and `onHighlight`** steer the tracing from outside.
- **A new update** runs a light in its agent's color, its text rises into the box and its bar grows. What was there before stands still.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Tracing works from the keyboard: focus does what hover does
- [ ] With 12 agents the row scrolls sideways and the wires follow
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- A sign-off is orange, not red. In this kit orange says "needs you" and red says "failed"; an agent that failed can stand on the same board.
- Wires that end at the same card share its last stretch, and there only the color of the uppermost can be seen.
- There are eight agent colors. From the ninth agent on they repeat, so two agents share one; the mark and the name still tell them apart. The fourth is close to the orange of a sign-off.
