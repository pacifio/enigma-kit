# Metrics Dashboard

Sales overview – KPI cards pick the metric, one Trend Chart switches between area and bars, with top products and channels – built from Stat Card and Trend Chart

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 171 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/metrics-dashboard.tsx` |
| Demo at | `src/gallery/demos/metrics-dashboard.tsx` |
| Kernel | `useControllable`, `formatCost`, `formatPercent` |
| Compose from | `stat-card`, `trend-chart`, `segmented-control`, `card`, `button` |
| Reference | `reference/affectui/references/items/metrics-dashboard-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/metrics-dashboard-clean` with a license |

## How to build it

A sales overview where the cards on top choose what the chart shows. The cards are a radio group, not buttons that happen to look selected. One aggregation function turns daily rows into any range and its predecessor. Export hands over exactly what is on screen.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The chosen card and the chart's title always match
- [ ] Export of a filtered view is filtered
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the period switch, Export, the KPI cards, the chart type, Compare and the chart
- ← / →: With the chart focused, moves the inspected point
- Home / End: Jumps to the first or last point
- ← / → / ↑ / ↓: On the KPI cards, the period or the chart type, picks the previous or next one
- Esc: Closes the chart's tooltip

## Needs these first

- [Stat Card](../components/stat-card.md)
- [Trend Chart](../components/trend-chart.md)

## Open

- **Filtering by a click on a channel.** Compact Breakdown can't report a chosen row, so the filter is a select.
- **Revenue is there three times.** Compact Breakdown always prints its total, so both lists repeat the first card.
- **Refund rate is by order day.** It is refunds divided by orders of the same day. A shop that counts by the day of the refund has to change `METRICS`.
- **Export** hands over the text and a file name. Saving it is up to the app.
