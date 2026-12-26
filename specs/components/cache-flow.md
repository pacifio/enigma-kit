# Cache Flow

Where an assistant's requests go – from each source through a semantic cache, straight to an answer or on to a model – with the hit rate and what every path carries

| | |
| --- | --- |
| Family | [Bands](../../docs/engines/flow.md) |
| Order | 138 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/cache-flow.tsx` |
| Demo at | `src/gallery/demos/cache-flow.tsx` |
| Kernel | `layoutFlow`, `band`, `formatPercent`, `formatCount` |
| Compose from | `segmented-control`, `badge` |
| Reference | `reference/affectui/references/items/cache-flow-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/cache-flow-clean` with a license |

## How to build it

Requests from their sources through a cache to an answer or a model. Bands from layoutFlow with one scale for the whole diagram. Moving dots suggest traffic: use a handful per band on a CSS offset-path, their number tied to the share, not one per request. The hit rate is the big number, with its change against the period before.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Hits and misses add up to what came in
- [ ] Reduced motion shows the bands without dots
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Sources can't be switched off to see the sum without them. That needs a second reading of every number on the card, and the spec doesn't ask for it.
- Six dots a band at most. They show direction and share, not real requests a second.
