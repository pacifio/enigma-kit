# Handoff Swimlanes

Who does what in an agent run, and where work changes hands – a lane per person, agent and tool, handoffs as arrows, approvals as diamonds you can approve in place

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 78 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/handoff-swimlanes.tsx` |
| Demo at | `src/gallery/demos/handoff-swimlanes.tsx` |
| Kernel | `layoutLayers`, `useNodeBoxes`, `elbow`, `Wire`, `useSize` |
| Compose from | `card`, `popover`, `button`, `badge` |
| Reference | `reference/affectui/references/items/handoff-swimlanes-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/handoff-swimlanes-clean` with a license |

## How to build it

A lane per participant, steps in order from left to right, arrows where work changes hands. The column of a step is its rank in the dependency graph, not its time, so the picture stays compact. Approvals are diamonds that can be decided in place. Lane names stick to the left while it scrolls.

## States to design

- `status`: queued, active, waiting, done, failed, skipped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] An arrow never runs through a box
- [ ] A failed step whose work was handed on shows both facts
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- A handover that goes back to an earlier step isn't drawn. The card of the step says "Back to".
- No zoom and no fit-to-width. A long run is read by scrolling, a crowd of lanes too.
- Lines may cross each other. They never run through a box or along a stranger's line.
