# Usage Meter

Plan usage and AI credits – a stacked credits meter by category, daily sparkline, limits and a button that speaks up near the limit

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 29 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/usage-meter.tsx` |
| Demo at | `src/gallery/demos/usage-meter.tsx` |
| Kernel | `useRolling`, `formatCount`, `formatPercent`, `formatAgo` |
| Compose from | `card`, `button`, `badge`, `segmented-control` |
| Reference | `reference/affectui/references/items/usage-meter-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/usage-meter-clean` with a license |

## How to build it

Plan usage as one bar split by what used it, with smaller limits below. From 80% the text changes, from 95% the button does. Unlimited is written, not drawn as an empty bar. When the credits come back is a date and "in 9 days". Forecasting "runs out on Friday" helps more than the percentage.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Over 100% is possible and looks different from full
- [ ] The upgrade button never shows without a reason
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Reaches the period switch, the bar, the sparkline and the button
- ← / →: Switch: picks the previous or next period. Bar: steps through the categories. Sparkline: steps through the days
- Esc: Hides the category or day readout

## Open

- The arrow keys step through the list under the bar, which lights the piece in the bar. The bar itself has no tab stop, so nothing is read twice.
- The forecast is a straight line from the start of the period to now. It doesn't know weekends or a sudden rise; `daily` could make it better.
- Dates and weekdays are in English and in the reader's own time zone.
