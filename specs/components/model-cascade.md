# Model Cascade

A fast model answers first, a large model takes what it isn't sure of and a person the rest – every request a square in the row where it stopped, with the cost saved

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 141 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/model-cascade.tsx` |
| Demo at | `src/gallery/demos/model-cascade.tsx` |
| Kernel | `formatCost`, `formatDuration`, `formatPercent`, `useGlide` |
| Compose from | `card`, `badge` |
| Reference | `reference/affectui/references/items/model-cascade-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/model-cascade-clean` with a license |

## How to build it

A small model first, a large one for what it isn't sure of, a person for the rest. Each request is a square that lands in the row where it stopped. Keep the last 120. The number people want is the saving against sending everything to the large model; show the formula in its tooltip.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Cost per request includes every tier it passed
- [ ] The baseline for the saving is named
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Time and cost are the averages of a tier. What one request really took and cost can't be passed in yet.
- Requests that are still on their way through the tiers aren't shown, only where they stopped.
