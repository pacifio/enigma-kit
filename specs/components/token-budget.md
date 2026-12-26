# Token Budget

How many tokens an agent's runs take against a limit – the average per run large, every run as a bar in its model's color, the part above the limit in pink

| | |
| --- | --- |
| Family | [Charts](../../docs/engines/chart.md) |
| Order | 57 of 174, wave 2 |
| Size | S |
| Build at | `src/components/ui/token-budget.tsx` |
| Demo at | `src/gallery/demos/token-budget.tsx` |
| Kernel | `linear`, `niceTicks`, `formatCount`, `useRoving` |
| Compose from | `card`, `tooltip` |
| Reference | `reference/affectui/references/items/token-budget-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/token-budget-clean` with a license |

## How to build it

Runs as bars in their model's color against a limit. What is above the limit changes color exactly at the line. The large number is the average per run, with how many went over. New runs come in on the right and the oldest leaves, gliding.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] "3 of 20 runs over the limit" is printed
- [ ] The legend shows only models in view
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves into the runs (one stop) and on to Open
- ArrowLeft / ArrowRight: Walks the runs and shows each one's model, tokens and how far it went over; Home and End jump to the oldest and the latest
- Esc: Lets go of the run

## Open

- The part of a bar over the budget is red, not pink. Pink is one of the colors a model can get, and Usage Meter already uses red for over the limit.
- The highlight belongs to a place, not to a run: when a new run arrives while someone is pointing, it moves on to the next one.
- The bars glide through the `x`, `y`, `width` and `height` of SVG shapes, not through transforms. Fine for the 40 it draws, not for hundreds.
