# Token Flow

Where an agent's tokens and cost go, as a Sankey diagram of cards – system prompt, tool results and memory flow into the models and on into answered, retried or cancelled

| | |
| --- | --- |
| Family | [Bands](../../docs/engines/flow.md) |
| Order | 140 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/token-flow.tsx` |
| Demo at | `src/gallery/demos/token-flow.tsx` |
| Kernel | `layoutFlow`, `band`, `useNodeBoxes`, `formatCount`, `formatCost` |
| Compose from | `card`, `segmented-control`, `badge` |
| Reference | `reference/affectui/references/items/token-flow-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/token-flow-clean` with a license |

## How to build it

Where tokens go: sources, models, outcomes. Bands from layoutFlow, cards on top of the nodes. Switching to cost re-lays out with the same order. Pointing at a card keeps its bands and fades the rest. Wasted tokens (retried, cancelled) are the finding, so sum them up in words.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Column totals match in both units
- [ ] Thin bands stay hoverable
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: The switch, then every card, column by column
- ↑ / ↓: The card above or below in its column – its path comes forward
- ← / →: The nearest card in the column before or after
- Home / End: The first source or the last outcome
- Enter / Space: Opens the card's details – a model's price per 1K, what came in and went out; again closes them
- Esc: Closes the details and lets go of what is lit, from anywhere
- ← / →: Tokens or $, on the switch

## Open

- Escape closes the details of a card, but doesn't let go of a path that is lit while the focus stays on its card. Moving the focus or the pointer does.
- Outcomes are never folded: more than about eight of them make the last column taller than the others. Sources and models fold.
- Below 520px the gaps between the columns are about 29px wide, so thin bands are steep and look like hairlines. The amounts stay on the cards.
