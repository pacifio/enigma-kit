# Token Forecast

What your agents used week by week and where it's heading – the line turning pink once a model joined, and a fan of the likely and possible forecast

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 107 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/token-forecast.tsx` |
| Demo at | `src/gallery/demos/token-forecast.tsx` |
| Kernel | `linePath`, `areaPath`, `linear`, `niceTicks`, `useRoving`, `formatCount` |
| Compose from | `segmented-control`, `tooltip`, `card` |
| Reference | `reference/affectui/references/items/token-forecast-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/token-forecast-clean` with a license |

## How to build it

Weeks used, then a fan for what is likely and what is possible. Measured and forecast must look different at a glance: solid against dashed and shaded. Events are marks on top with a line down. The forecast comes from the caller, with its method named in a tooltip.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The fan starts exactly at the last measured point
- [ ] "Likely" and "possible" are defined in words
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: The period switch, the chart, then each event's logo
- ← / →: Read the week before or after – on the chart
- Home / End: The first or the last week
- Esc: Hide the tooltip

## Open

- No forecast is calculated here. Points, both ranges and the words for them come from the caller; without `method` the legend only explains them in general.
- No line in a second color. A color would have to mean something, and dashed already says that it is a guess.
- Events are read with their week, in the tooltip and for screen readers. They are no tab stops of their own.
- The names of events next to their marks hide where they don't fit, and while a tooltip is open.
