# Agent Router

A router agent sorting incoming requests to the agents that handle them – a light runs to the chosen agent with a confidence, and unsure requests go to a person

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 86 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-router.tsx` |
| Demo at | `src/gallery/demos/agent-router.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `Wire`, `formatPercent` |
| Compose from | `card`, `badge`, `button` |
| Reference | `reference/affectui/references/items/agent-router-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-router-clean` with a license |

## How to build it

Requests in, router in the middle, agents out. The confidence is on the wire's label, and every agent's score is in the request's card as small bars. Below the threshold it goes to a person, on a different side of the diagram so that path is unmistakable. Rerouting by hand sends a new light and is recorded as a correction.

## States to design

- `status`: new, routing, routed, escalated, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The reason for a choice is one click away
- [ ] Unsure requests never look like routed ones
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: One stop for the whole map
- ← / → / ↑ / ↓: Walk the cards – the request on top, the router, each agent and its task queue
- Home / End: First or last card
- Enter / Space: On a request: opens why it went where it went. On an agent: keeps its requests clear and fades the rest
- Esc: Closes the open request, or clears the agent you look at

## Open

- Tags on requests and a load bar per agent. The number waiting says the same in fewer pixels.
- Another direction than left to right. Below the width for three columns it is a list.
