# Compact Breakdown

A total split into its parts in one small card – numbers roll, the bar glides and the ranked rows trade places when the period changes

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 27 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/compact-breakdown.tsx` |
| Demo at | `src/gallery/demos/compact-breakdown.tsx` |
| Kernel | `useRolling`, `useGlide`, `formatPercent`, `formatCount` |
| Compose from | `segmented-control`, `badge`, `card` |
| Reference | `reference/affectui/references/items/compact-breakdown-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/compact-breakdown-clean` with a license |

## How to build it

One total split into ranked parts. When the period changes the number rolls, the bar's segments glide and rows trade places through useGlide. Colors belong to the item, not to its rank, or they swap when ranks do. Pointing at a row lights its segment and puts its number on top.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Percentages add up to 100 as printed
- [ ] An item keeps its color for good
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the period switch, then through the rows – a focused row is highlighted like a hovered one
- ← / →: In the period switch: previous or next period (wraps around)
- Home / End: In the period switch: first or last period

## Open

- A part under half a percent prints 1%, not <1%. That is what lets the printed numbers add up to 100.
- Colors are kept for the life of the card. After a reload an id mostly gets the same one, but with two ids that point to the same color it can depend on which others are there. Pass `color` where it has to be certain.
- The rows are one tab stop with arrow keys, as `docs/accessibility.md` asks for long lists. The reference tabs through every row.
- A part that isn't in the new period leaves its row at once, while its piece of the bar shrinks away.
