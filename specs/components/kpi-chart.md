# KPI Chart

Metric card with a multi-line chart and a tooltip that follows the pointer

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 28 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/kpi-chart.tsx` |
| Demo at | `src/gallery/demos/kpi-chart.tsx` |
| Kernel | `linePath`, `linear`, `niceTicks`, `useSize`, `useRoving` |
| Compose from | `trend-chart`, `card`, `badge`, `tooltip` |
| Reference | `reference/affectui/references/items/kpi-chart-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/kpi-chart-clean` with a license |

## How to build it

A headline number over a multi-line chart. Draw the lines with trend-chart. The tooltip snaps to the nearest point on the x axis and lists every line in the order of their values there. Direct labels at the line ends beat a legend while there are four or fewer. Gaps in the data are gaps in the line.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Arrows walk through the points and read them out
- [ ] Zero-only data says so instead of drawing a flat line at the bottom
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Focus the chart
- ← / →: Move to the previous or next point
- Esc: Close the tooltip

## Needs these first

- [Trend Chart](../components/trend-chart.md)

## Open

- The lines over `max` can only be added up or left out. Rates need `rest="hide"`; the card can't tell a rate from a count.
- In a card under 420px the Trend Chart shows a legend instead of labels at the line ends, and a first load can't keep room for it: the card grows by that line when the data arrives.
