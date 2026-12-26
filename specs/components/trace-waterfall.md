# Trace Waterfall

Where the time and money of an agent run go – every LLM call, tool call and sub-agent as a bar on a live timeline, with cost per step and the slowest call marked

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Time axes](../../docs/engines/timeline.md) |
| Order | 3 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/trace-waterfall.tsx` |
| Demo at | `src/gallery/demos/trace-waterfall.tsx` |
| Kernel | `nestSpans`, `flatten`, `linear`, `timeTicks`, `axisSpan`, `useNow`, `rollup`, `formatDuration`, `formatCost`, `useRoving` |
| Compose from | `badge`, `popover`, `button`, `code-block` |
| Reference | `reference/affectui/references/items/trace-waterfall-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/trace-waterfall-clean` with a license |

## How to build it

The one diagram every agent product needs. Rows from flatten, bars on a shared axis that grows in round steps, running bars reaching to now. Names stay in a fixed column, the timeline scrolls. Mark the slowest leaf in words. A row opens its input, output and error under itself. Short spans get a minimum width, their real duration is in the label. Shipped as a worked example.

## States to design

- `status`: running, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Bars don't shrink a little on every tick
- [ ] Left and right arrows fold and open like in any tree
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves into the waterfall (one row is in the tab order) and on to the details window
- ArrowUp / ArrowDown: Moves between the rows; Home and End jump to the first and the last
- ArrowRight: Opens a folded span, or moves to its first child
- ArrowLeft: Folds an open span, or moves to its parent
- Enter / Space: Opens or closes the details of the focused span
- Esc: Closes the details
