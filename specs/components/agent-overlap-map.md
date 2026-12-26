# Agent Overlap Map

Where the work of people's AI agents collides – every agent a chip, every open conflict a badge with a curve to each agent involved, ranked by how urgent it is

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 129 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/agent-overlap-map.tsx` |
| Demo at | `src/gallery/demos/agent-overlap-map.tsx` |
| Kernel | `useNodeBoxes`, `curve`, `Wire`, `useRoving` |
| Compose from | `badge`, `popover`, `avatar` |
| Reference | `reference/affectui/references/items/agent-overlap-map-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-overlap-map-clean` with a license |

## How to build it

Conflicts as badges between the agents they involve. Sort conflicts by severity and place each badge at the mean of its agents' positions, then push overlapping badges apart along one axis. Pointing at a conflict brings its wires up and the rest down. People without conflicts are a line of names at the bottom, so the good news is visible too.

## States to design

- `severity`: high, medium, low
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Severity is written on the badge
- [ ] 15 conflicts among 20 agents stay readable by pointing
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- A new conflict can reorder the whole map, and the cards jump there without gliding.
- Narrow, only the conflicts are listed. An agent's own card with all of its overlaps exists only in the wide map.
