# Breakdown Chart

Stacked bar chart with measure, slice and segment pickers, a hover breakdown and a linked table

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 60 of 174, wave 2 |
| Size | L |
| Build at | `src/components/ui/breakdown-chart.tsx` |
| Demo at | `src/gallery/demos/breakdown-chart.tsx` |
| Kernel | `linear`, `niceTicks`, `useSize`, `useRoving`, `formatCount` |
| Compose from | `select`, `card`, `tooltip` |
| Reference | `reference/affectui/references/items/breakdown-chart-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/breakdown-chart-clean` with a license |

## How to build it

Stacked bars with three pickers: what to measure, what along the axis, what to stack by. Aggregate in a pure function from flat records. The largest segment sits at the bottom and the order is the same in every bar. Above six segments, fold the rest into Other. The table under it shows the same numbers and shares the highlight.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Totals match the table exactly
- [ ] Changing a picker glides the bars instead of redrawing
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Move through the pickers, the bars and the legend
- ↑ / ↓: Move through an open picker
- Escape: Close a picker

## Open

- With another dimension on the axis no bar stays the same thing. The bars then turn into the new ones where they stand; only a new measure or stacking moves the very same bars.
- Amounts below zero are left out and counted as unknown. A stack can't show them.
- The table is wider than a narrow card and scrolls sideways there, between the name and the total.
- "12 more" can be far taller than the rest. Its bar is cut then, with its number on top.
