# Approval Card (Beautiful UI)

Questions the agent asks before it acts, one at a time with a 1/3 counter, options and a field for something else.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/approval-card.tsx` |
| Current version | `npm run sync:beautiful -- approval-card` writes `src/beautiful/official/components/primitives/ApprovalCard.tsx` |
| Closest in affectUI | [Decision Card](../components/decision-card.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#approval-card |

## The idea worth taking

Several small questions in one card that keeps its size, instead of three cards in a row.

## Decision: base for the spec

This is what affectUI calls decision-card, not an approval. Name it decision-card in your code to avoid two meanings of "approval".

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
