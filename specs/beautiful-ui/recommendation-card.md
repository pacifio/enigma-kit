# Recommendation Card (Beautiful UI)

A suggestion with a three-bar confidence meter, alternatives in a drawer and Accept.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/recommendation-card.tsx` |
| Current version | `npm run sync:beautiful -- recommendation-card` writes `src/beautiful/official/components/primitives/RecommendationCard.tsx` |
| Closest in affectUI | [Smart Recommendation](../components/smart-recommendation.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#recommendation-card |

## The idea worth taking

Named things in the sentence are chips, so the one value that matters stands out.

## Decision: choose one

affectUI's smart-recommendation is free, has undo and is already here. Use that and take the chips.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
