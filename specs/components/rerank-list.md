# Rerank List

What a search found for a question and what a reranker kept – each chunk with its similarity and relevance, and a line that cuts off what goes into the prompt

| | |
| --- | --- |
| Family | [Tables and grids](../../docs/engines/table.md) |
| Order | 109 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/rerank-list.tsx` |
| Demo at | `src/gallery/demos/rerank-list.tsx` |
| Kernel | `useGlide`, `formatPercent`, `linear` |
| Compose from | `badge`, `card`, `segmented-control` |
| Reference | `reference/affectui/references/items/rerank-list-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/rerank-list-clean` with a license |

## How to build it

What the search found and what the reranker kept. Two scores per chunk as small bars; after reranking the rows glide to their new places and a line cuts off what goes into the prompt. Show how far each moved (up 6, down 3). The snippet marks the words that matched.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] With zero results above the line it says the answer has no sources
- [ ] Old and new rank are both visible
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Pause or Play, then the list as one stop – it starts at rank 1 – then the arrows when paused
- ↑ / ↓ / Home / End: In the list: the chunk one rank up or down, the first or the last – in the order they stand, not the order they came in

## Open

- One question at a time. The reference plays several one after the other; here the app gives the next `query` and `chunks`, and the rows move when the last score is in.
- Below 560px the row leaves out the similarity and the source. Opening it shows both.
- Scores are shares from 0 to 1. A reranker that answers with raw scores (logits) needs them turned into shares first.
