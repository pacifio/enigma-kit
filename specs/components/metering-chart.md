# Metering Chart

Usage per day as soft gradient bars drifting from blue to lilac, with a live bar for today that keeps growing, a Real-time badge and rolling totals

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 106 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/metering-chart.tsx` |
| Demo at | `src/gallery/demos/metering-chart.tsx` |
| Kernel | `linear`, `niceTicks`, `useRolling`, `useSize`, `useRoving`, `formatCount` |
| Compose from | `badge`, `tooltip`, `card` |
| Reference | `reference/affectui/references/items/metering-chart-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/metering-chart-clean` with a license |

## How to build it

Usage per day with today's bar still growing. Compare today with the same hour of other days, not with full days, or every morning looks like a drop. The gradient across the bars carries no meaning, so keep the live bar in a flat accent. Totals roll.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Today is labelled as unfinished
- [ ] Missing days leave a slot
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Focus the chart
- ← / →: Move to the previous or next day
- Home / End: Jump to the first day or today
- Esc: Close the tag

## Open

- The tooltip has one number per day, no breakdown by tool or model.
- The colors of past days run from blue to violet and can't be changed. They mean nothing but age.
- Only the latest `max` days (60) are drawn and counted in the total. The line under the chart names the dates.
