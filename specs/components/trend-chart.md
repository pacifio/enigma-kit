# Trend Chart

The chart on its own for any card or layout – line, area, bars or a sparkline from the same data, with a tooltip and this period against the last

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 7 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/trend-chart.tsx` |
| Demo at | `src/gallery/demos/trend-chart.tsx` |
| Kernel | `linePath`, `areaPath`, `smoothPath`, `linear`, `niceTicks`, `useSize`, `useRoving` |
| Compose from | `tooltip`, `skeleton` |
| Reference | `reference/affectui/references/items/trend-chart-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/trend-chart-clean` with a license |

## How to build it

The chart other components reuse: line, area, bars or sparkline from one data shape. Accept a controlled highlighted index so several charts move together. Bars start at zero, always; lines may zoom in, and then the axis says so. Previous period is dashed for lines and pale for bars. kpi-chart and the dashboards are made of it.

## States to design

- `variant`: line, area, bar, sparkline
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Two charts with a shared index stay in step
- [ ] 1,000 points are thinned before drawing, with peaks kept
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Zooming into a range. tool-call-lens has it, and can hand its range to this chart through `labels` and `series`.

## Keyboard in the reference

- Tab: Focus the chart
- ← / →: Move to the previous or next point
- Home / End: Jump to the first or last point
- Esc: Close the tooltip
