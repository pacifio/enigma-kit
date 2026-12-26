# Model Fit

Which local open-weight models run on your machine – how much memory each needs, and switching the quantization recolors which ones fit

| | |
| --- | --- |
| Family | [Tables and grids](../../docs/engines/table.md) |
| Order | 149 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/model-fit.tsx` |
| Demo at | `src/gallery/demos/model-fit.tsx` |
| Kernel | `formatPercent`, `linear`, `useControllable` |
| Compose from | `segmented-control`, `badge`, `card` |
| Reference | `reference/affectui/references/items/model-fit-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/model-fit-clean` with a license |

## How to build it

Which local models fit in memory. Size is parameters times bits divided by eight, plus room for context; write that function down and let the caller override it with measured sizes. Each model is a bar against the free memory. Switching the quantization recolors, the order stays. "Fits, but tight" is a third answer.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The estimate is labelled as one
- [ ] A model that almost fits says how much is missing
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the quantization switch
- ← / →: Picks the previous or next quantization (mirrored in right-to-left pages)
- Home / End: Picks the first or last quantization

## Open

- The room for the context is one fixed amount (0.6 GB). A real one depends on the model's layers and the length of the text, which the data doesn't have. Pass measured `sizes` where it matters.
- Sorting is left out on purpose: the order is the caller's and stays.
