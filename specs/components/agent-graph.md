# Agent Graph

Agents and the tools they call as a living network – a pulse along the link for every call and its answer, and agents that turn amber when they need you

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 84 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-graph.tsx` |
| Demo at | `src/gallery/demos/agent-graph.tsx` |
| Kernel | `ring`, `curve`, `Wire`, `useSize`, `useNow` |
| Compose from | `popover`, `badge` |
| Reference | `reference/affectui/references/items/agent-graph-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-graph-clean` with a license |

## How to build it

The lead in the middle, agents on an inner ring, their tools outside, each tool placed at its agent's angle so wires stay short. Don't use a force simulation: it never holds still and two loads look different. Each new call id sends one light along the wire; when many arrive at once, cap it at one light per wire at a time. A shared tool goes to the midpoint of its agents' angles.

## States to design

- `status`: idle, working, waiting, error, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The same data always gives the same picture
- [ ] At 320px the rings become a list with the same information
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves between the nodes (and the "needs you" / "failed" chips); a focused node lights up its neighbourhood
- Enter / Space: Opens or closes the focused node's card
- Esc: Closes the card and returns focus to its node

## Open

- Cost or heat per call. The model has no cost for a single call between agent and tool, only for spans.
- A diagram for many agents. The seats around the lead hold about four agents with six tools. Whatever doesn't fit without a wire crossing a card becomes the list.
- A light that runs while the layout changes may start again, because its path is a new one.
