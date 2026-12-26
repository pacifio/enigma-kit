# Thinking (Beautiful UI)

A line such as "Thought for 4 seconds" that opens into a trace. Four kinds of trace: steps, reasoning, search, code.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/thinking.tsx` |
| Current version | `npm run sync:beautiful -- thinking-state` writes `src/beautiful/official/components/primitives/ThinkingState.tsx` |
| Closest in affectUI | [Thinking State](../components/thinking-state.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#thinking-state |

## The idea worth taking

One header for four kinds of content, so the thread keeps one rhythm whatever the model did.

## Decision: base for the spec

Use it as the starting point for affectUI's thinking-state spec; replace the demo timers with real events.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
