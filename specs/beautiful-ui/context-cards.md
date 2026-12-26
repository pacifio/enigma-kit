# Context Cards (Beautiful UI)

Retrieved passages as cards with their length and the file they came from.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/context-cards.tsx` |
| Current version | `npm run sync:beautiful -- context-cards` writes `src/beautiful/official/components/primitives/ContextCards.tsx` |
| Closest in affectUI | [Rerank List](../components/rerank-list.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#context-cards |

## The idea worth taking

Length and source on every passage, which makes retrieval inspectable.

## Decision: keep

Keep it for "what did it read", and rerank-list for "why these ones".

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
