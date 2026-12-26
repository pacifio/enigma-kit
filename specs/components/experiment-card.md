# Experiment Card

An A/B test in two lines that quietly unfolds on hover – variants linked to a tiny chart, a metric switch with rolling numbers, and a winner you pick with a click

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 105 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/experiment-card.tsx` |
| Demo at | `src/gallery/demos/experiment-card.tsx` |
| Kernel | `Fold`, `linePath`, `linear`, `formatPercent`, `useControllable` |
| Compose from | `badge`, `segmented-control`, `button`, `card` |
| Reference | `reference/affectui/references/items/experiment-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/experiment-card-clean` with a license |

## How to build it

An A/B test in two lines that opens into its variants. Show the interval next to the lift; a bare "+11%" invites wrong calls. Whether lower is better is part of the metric. Picking a winner before there is enough data asks once. Hover opens it on a desktop, a tap or key does it everywhere.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] "Not enough data yet" is a state of its own
- [ ] The control is labelled as such
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter / Space: On the card: opens or closes it
- ← / →: In the metric switch: previous or next metric (wraps around)
- Tab: Through the metric switch, the variants and the action
- Space: On a variant: picks it as the winner, or takes the pick back
- Esc: Closes the card and returns focus to it

## Open

- The details open under the row, so hovering moves what is below. In a list of cards, pass `hover={false}`.
- A tap outside doesn't close the details; a second tap on the row does.
- No color per variant and no custom status words. The verdict comes from the range, and the ranges come from the caller. Nothing is tested for significance here.
