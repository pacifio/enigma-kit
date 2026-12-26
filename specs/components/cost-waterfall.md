# Cost Waterfall

Where the money and tokens of an agent run go – every LLM call, tool call and sub-agent as a waterfall step, the most expensive on top, with a switch between cost and tokens

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 61 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/cost-waterfall.tsx` |
| Demo at | `src/gallery/demos/cost-waterfall.tsx` |
| Kernel | `nestSpans`, `rollup`, `linear`, `niceTicks`, `formatCost`, `formatCount`, `Fold` |
| Compose from | `segmented-control`, `badge`, `popover` |
| Reference | `reference/affectui/references/items/cost-waterfall-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/cost-waterfall-clean` with a license |

## How to build it

Steps that add up to the total: each bar starts where the one before ended. Sort by cost, but let people switch to run order. A branch is one bar that opens into its parts. The switch between dollars and tokens keeps the rows and glides the bars. Negative amounts (cache credits) step back. Unknown prices are named, never counted as zero.

## States to design

- `status`: running, done, failed
- `status`: running, done, failed
- `mode / defaultMode`: cost, tokens
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The last bar ends exactly at the total shown on top
- [ ] "Price unknown for 2 calls" appears when it applies
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the switch, the most expensive step and into the rows – the rows are one stop
- ArrowUp / ArrowDown: Moves between the rows; Home and End jump to the first and the last
- ArrowRight: Opens a folded sub-agent, or moves to its first step
- ArrowLeft: Folds an open sub-agent, or moves to its parent
- Enter / Space: Opens or closes the details of the focused step
- Esc: Closes the details and returns to the row – also from inside them

## Open

- Changing the order glides the rows up and down, but a bar jumps to its new place from left to right: moving a row in the page ends its transitions. Switching between cost and tokens glides, as long as the order of the rows stays.
- An agent's work with only some prices missing shows what is known. How many are missing is in its details and on top, not in the row.
- Steps without cost or tokens are counted at the end, not listed.
- The list isn't virtual. Some hundred rows are fine.
