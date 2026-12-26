# Critical Path

An agent run's spans on a timeline, one lane per agent – the critical path that decides when the run ends in full tint, and drag a span to see a what-if

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 123 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/critical-path.tsx` |
| Demo at | `src/gallery/demos/critical-path.tsx` |
| Kernel | `criticalPath`, `linear`, `timeTicks`, `useDrag`, `packRows`, `formatDuration` |
| Compose from | `popover`, `badge`, `button` |
| Reference | `reference/affectui/references/items/critical-path-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/critical-path-clean` with a license |

## How to build it

A trace where the chain that decides the end is in full color and the rest is pale. Dragging a bar's edge asks "what if this took half as long": recompute starts from dependencies in a pure function and show the new end next to the old one. Slack is drawn as a thin tail, so it is clear why shortening some bars changes nothing.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The what-if has an obvious reset
- [ ] Shortening a bar off the path changes the end by 0
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- A step can't be given to another agent in a what-if. The spec asks for shorter and longer only, the reference has both.
- Bars don't glide after a change by keyboard, they jump: the lines between them come from the shared lanes and don't ease there. An outline shows where the changed step was.
- A step that still runs can't be made shorter or longer, because nobody knows how long it takes.
- Only one chain is marked when two take equally long. The other one has no tail, which is the only sign of it.
- The names of steps stand in the timeline where there is room for them. The list below it has all of the critical ones.
