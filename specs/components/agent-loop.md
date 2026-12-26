# Agent Loop

A run of agents working in steps – Plan, Build, QA, Review, Security – as a row of cards, with every time the run went back drawn as a counted arc underneath

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 85 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/agent-loop.tsx` |
| Demo at | `src/gallery/demos/agent-loop.tsx` |
| Kernel | `loopBack`, `useNodeBoxes`, `Wire`, `formatCount`, `formatDuration` |
| Compose from | `card`, `popover`, `badge` |
| Reference | `reference/affectui/references/items/agent-loop-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-loop-clean` with a license |

## How to build it

A row of step cards; every time the run went back is one arc under the row, with a count. Merge repeats between the same two steps into one arc, and stack arcs by span so short ones sit inside long ones. The current step is the only one with color. Clicking an arc lists the reasons it went back, which is what people want to know.

## States to design

- `status`: queued, running, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Arc 3×: three reasons in its card
- [ ] Eight steps scroll sideways with the arcs attached
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Steps, then the loop counts, then the artifacts
- ← / →: The previous or next step (↑ ↓ when stacked)
- Home / End: The first or last step
- Enter / Space: Open the card of a step, a count or an artifact
- Esc: Close the card – focus goes back

## Open

- The row of artifacts per step from the reference. It would need a second line of cards under arcs that already use that room.
- Reasons are only in the details of an arc. On the wire there is room for a count, not for a sentence.
