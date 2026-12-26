# Plan vs Actual

An agent's plan against what really happens – every step's bar grows over its dashed planned ghost, overruns turn amber, and the expected finish moves away from the planned one

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 73 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/plan-vs-actual.tsx` |
| Demo at | `src/gallery/demos/plan-vs-actual.tsx` |
| Kernel | `linear`, `timeTicks`, `elbow`, `useNow`, `formatDuration` |
| Compose from | `badge`, `popover` |
| Reference | `reference/affectui/references/items/plan-vs-actual.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/plan-vs-actual` with a license |

## How to build it

A dashed outline for the plan and a solid bar for what happened, on one row per step. Overrun is the part past the outline, in amber. Steps that haven't started slide with their dependencies, and the expected finish moves away from the planned one with the difference in words. Keep both finishes labelled.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] "3 min later than planned" is printed
- [ ] Planned outlines never move
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the steps – the focused one shows what it waits for and what waits for it

## Open

- Spans that aren't in the plan are left out. Unplanned work deserves a row of its own, but the spec doesn't say where it counts.
