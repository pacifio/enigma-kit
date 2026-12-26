# Insight Cards (Beautiful UI)

Findings written by the agent, one per page, each with a small chart you can scrub and a follow-up question.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/insight-cards.tsx` |
| Current version | `npm run sync:beautiful -- insight-cards` writes `src/beautiful/official/components/primitives/InsightCards.tsx` |
| Closest in affectUI | [KPI Chart](../components/kpi-chart.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#insight-cards |

## The idea worth taking

The sentence comes first and the chart is its evidence.

## Decision: keep

Keep as the "insight" pattern; draw its charts with trend-chart when that exists. It needs the liveline package.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
