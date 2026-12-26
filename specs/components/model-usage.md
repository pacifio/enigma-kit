# Model Usage

How much each AI company's models were used – one stacked bar per company with a segment per model, switch between tokens, cost and requests, and see what it all went into

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 147 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/model-usage.tsx` |
| Demo at | `src/gallery/demos/model-usage.tsx` |
| Kernel | `linear`, `niceTicks`, `useGlide`, `formatCount`, `formatCost` |
| Compose from | `segmented-control`, `badge`, `card`, `tooltip` |
| Reference | `reference/affectui/references/items/model-usage-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/model-usage-clean` with a license |

## How to build it

One stacked bar per provider with a segment per model in shades of one color. Order providers by total and keep that order when the unit changes. Label a segment only if it is tall enough. Below, what the usage went into, as a list that shares the hover.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Switching units keeps every bar in its place
- [ ] Provider logos are the caller's, with permission
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Two stops: the measure switch, then the chart
- ← / →: Walk the bars – each shows its models in the card and its company's tasks below
- Home / End: The first, the last bar
- Esc: Close the card
