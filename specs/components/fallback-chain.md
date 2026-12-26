# Fallback Chain

One request finding a model that answers, as a flow diagram – it branches to each model in fallback order, failed branches break red, the one that answers runs on to the response

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 43 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/fallback-chain.tsx` |
| Demo at | `src/gallery/demos/fallback-chain.tsx` |
| Kernel | `useNodeBoxes`, `elbow`, `Wire`, `useNow`, `formatDuration`, `formatCost` |
| Compose from | `card`, `badge`, `button` |
| Reference | `reference/affectui/references/items/fallback-chain-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/fallback-chain-clean` with a license |

## How to build it

One request trying models in order. Show the order as a vertical list between request and response, with wires in from the left and out to the right. A failed branch turns red and stops short of the model; the one that answered carries the line through. State why each failed in a few words. Skipped ones stay visible but quiet.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] If all fail, the end says so and offers Retry
- [ ] The time of the failed tries is part of the total
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the request, each model and the response – each opens its hover card while focused; then the Retry button once every model failed

## Open

- No hover cards. A model with more to say, the request and the response open their details with a click, Enter or a tap; hover cards never open on touch. Only cards that open are in the tab order, as one stop with arrow keys.
- The state words are the kernel's: queued, running, done, failed, skipped instead of waiting, trying, answered.
- No logos on the cards. `request.icon` and `response.icon` take one; a model's place is taken by its status glyph.
- The light on a wire that is already blue is hardly visible. That is the kernel's `Wire`.
- The second half of the file (node card, details, heading, wires, tree keys) is shared by the family and belongs into the kernel.
