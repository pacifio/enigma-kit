# Stat Card

One number with its label, how it changed – green or red, lower can be better – and room for a chart below or beside it; numbers roll, the card can be a link

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 26 of 174, wave 1 |
| Size | S |
| Build at | `src/components/ui/stat-card.tsx` |
| Demo at | `src/gallery/demos/stat-card.tsx` |
| Kernel | `useRolling`, `formatPercent` |
| Compose from | `card`, `badge`, `skeleton` |
| Reference | `reference/affectui/references/items/stat-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/stat-card-clean` with a license |

## How to build it

One number, its label, how it changed. Direction and judgement are separate: errors going down is green. Say compared to what. Loading keeps the exact size. The whole card may be a link, with one focus ring and any small control inside still clickable.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Loading and loaded have the same height
- [ ] Up and down are shown by an arrow as well as color
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Focus the card when it is a link or a button, then the chart inside it
- Enter: Open the card's link or press its button

## Open

- The sparkline's tooltip is the Trend Chart's own. In a card under about 200px it can reach past the card's edge; keeping it inside belongs in `trend-chart`.
- While loading, the chart's height is only kept if `chart` is passed then too, with empty data. The card can't know the height of something it hasn't been given.
