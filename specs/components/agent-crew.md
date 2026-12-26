# Agent Crew

A lead and its sub-agents as one live tree of cards – each card shows what the agent does right now, its context and tools, with handoffs running along the connectors

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 44 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/agent-crew.tsx` |
| Demo at | `src/gallery/demos/agent-crew.tsx` |
| Kernel | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `formatCount`, `AgentMark` |
| Compose from | `card`, `popover`, `badge` |
| Reference | `reference/affectui/references/items/agent-crew-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-crew-clean` with a license |

## How to build it

Org-chart layout with rich cards: name, the one line of what it is doing, a thin context bar. Below a certain width stop drawing a tree and indent instead. A handoff is an event with an id; when a new id shows up, run a light along the wires between the two cards through their common ancestor. Details open in place as a second card anchored to the first, so the tree never reflows around them.

## States to design

- `CrewAgent.status`: active, idle, paused, waiting, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The context bar changes color at 80% and 95% and says the number
- [ ] A handoff between cousins travels through the lead
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves into the crew – one stop for all cards – then to the project switcher
- ← / → / ↑ / ↓: Walks the cards
- Home / End: The lead, the last card
- Enter / Space: Opens or closes the card's details
- Esc: Closes the message field, then the details – focus goes back to the card
- ↑ / ↓ / Enter: In the project switcher: picks a project; Esc closes it

## Open

- No project switcher. It is a `select` next to the crew and a different `agents` prop.
- No steering and no message field of its own. `renderDetails` puts buttons into the details; what they do is the app's.
- The card a handoff reaches doesn't light up. The light ends there, and a line under the crew says who handed over what.
- Idle is the kernel's `queued` and reads Queued.
- More than three sub-agents side by side don't fit into 760px and turn into the list, as in the reference. There is no sideways scroll.
- Tools are names, not logos.
