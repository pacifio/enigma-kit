# Reasoning Summary

How an agent spent its time on one answer, in one small card – a bar with a segment per step, the time per kind, the models that took part and the sources it searched

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 50 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/reasoning-summary.tsx` |
| Demo at | `src/gallery/demos/reasoning-summary.tsx` |
| Kernel | `formatDuration`, `formatCount`, `formatCost`, `Fold`, `useNow` |
| Compose from | `card`, `badge`, `avatar` |
| Reference | `reference/affectui/references/items/reasoning-summary-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/reasoning-summary-clean` with a license |

## How to build it

How one answer came about: a segmented bar, time per kind, the models, the sources. Summarize what was done, never print hidden reasoning. While it runs, the bar keeps room for the estimate. Pointing at a kind lights its segments. Sources are stacked logos that open into a list.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Segments add up to the total time
- [ ] Under a second of work collapses to one line
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Four stops: the kinds, the models, Sources, Steps
- ← / → / ↑ / ↓: Walk the kinds (two columns) or the models – what belongs with the focused one lights up
- Home / End: The first, the last kind or model
- Enter / Space: Open or close a model's details, the Sources list or the Steps list
- Esc: Close whatever is open

## Open

- Sources and steps open inside the card, not in a layer of their own.
- With hundreds of short steps the bar merges neighbors, so its thinnest segments are not to scale. The times beside it are.
