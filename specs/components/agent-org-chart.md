# Agent Org Chart

An org chart of people and AI agents – people own agents, reporting lines run between them, and an escalation travels up to the person who owns the agent

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 128 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/agent-org-chart.tsx` |
| Demo at | `src/gallery/demos/agent-org-chart.tsx` |
| Kernel | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire` |
| Compose from | `card`, `badge`, `button`, `avatar` |
| Reference | `reference/affectui/references/items/agent-org-chart-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-org-chart-clean` with a license |

## How to build it

People and agents in one reporting tree. Agents belong to a person, so an escalation climbs from the agent to the nearest person above, as a light along those wires, and lands as a request on that person's card. People are photos or initials, agents are marks; never mix the two. Collapse branches that don't fit rather than shrinking type.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Every agent has a person above it, or is flagged
- [ ] An escalation can be answered on the card
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: One stop for the whole chart
- ↑ / ↓: Tree: up to whom it reports, down to the first one under it. List: the card before or after
- ← / →: Tree: the card beside it on the same level. List: up to whom it reports, down to the first one under it
- Home / End: The top or the last card
- Enter / Space: Opens or closes the card's details – with a request in it, focus goes straight to Approve
- Tab: In the details: Reply and Approve
- Esc: Closes the details and goes back to the card

## Open

- One request per person shows at a time; the rest is counted ("2 more after this").
- If the branch opened by hand doesn't fit even with all others folded, the chart turns into the list.
- Right-to-left: the wires aren't mirrored.
