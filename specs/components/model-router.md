# Model Router

How a gateway splits its traffic across AI models – streaks of light into each model's line, as wide as its share; pick Cost, Balanced or Quality and the split and price change

| | |
| --- | --- |
| Family | [Bands](../../docs/engines/flow.md) |
| Order | 139 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/model-router.tsx` |
| Demo at | `src/gallery/demos/model-router.tsx` |
| Kernel | `band`, `layoutFlow`, `formatCost`, `formatPercent`, `useControllable` |
| Compose from | `segmented-control`, `button`, `badge` |
| Reference | `reference/affectui/references/items/model-router-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/model-router-clean` with a license |

## How to build it

Traffic split across models as bands from one source, with a table of the same numbers. Switching the strategy glides widths to the new split and shows the blended price before and after. Changes are a draft until deployed; the button holds the promise and the version goes up by one.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Shares are normalized to 100% and printed that way
- [ ] An undeployed change is visible as such
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- No setting for a fallback model. It is a second decision with its own promise ("when Large fails, Flash answers") and would need its own row, draft and version text.
- No streaks on the bands. The router shows a rule, not traffic: nothing here is measured live.
- Shares can't be edited by hand, only by strategy. `splitTraffic` already evens out any numbers.
