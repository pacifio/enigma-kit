# Confidence Gate

Where to draw the line between what an AI decides on its own and what a person checks – every decision on a score scale, and a threshold you drag across them

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 93 of 174, wave 3 |
| Size | L |
| Build at | `src/components/ui/confidence-gate.tsx` |
| Demo at | `src/gallery/demos/confidence-gate.tsx` |
| Kernel | `linear`, `useDrag`, `formatPercent`, `useRoving` |
| Compose from | `badge`, `card` |
| Reference | `reference/affectui/references/items/confidence-gate-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/confidence-gate-clean` with a license |

## How to build it

Decisions as squares stacked over a score axis, with a threshold you drag through them. Left goes to a person, right runs alone, and the two counts with their error rates update as you drag, which is what makes it a tool and not a chart. Snap to hundredths. Wrong ones are marked by shape as well as color. The handle is a slider for the keyboard.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Moving the line updates "wrong ones let through"
- [ ] 80 decisions stay separate squares
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- No card with the newest decision and no lights running to the two sides, as the reference has them. The spec asks for the tool, not for the flow; a flow component can stand next to it.
- New decisions aren't announced. A caller that streams them can do that better, it knows how often.
- Dragging starts at the label of the line, not at the line, so that the squares under it can still be pointed at.
- On a 380px screen the squares are 3 to 4px. They are still separate, but too small to tap one at a time; the arrow keys work.
- One score with 80 decisions makes the chart 320px high. Above 80 the rest is a number on top, and wrong ones among them are only in the counts.
