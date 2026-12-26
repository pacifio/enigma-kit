# Tool Chips (Beautiful UI)

Tool calls as one-line chips, a summary line "4 tool calls, 2 messages", and the changed files with +/− counts.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/tool-chips.tsx` |
| Current version | `npm run sync:beautiful -- tool-chips` writes `src/beautiful/official/components/primitives/ToolChips.tsx` |
| Closest in affectUI | [Tool Call Card](../components/tool-call-card.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#tool-chips |

## The idea worth taking

File chips with line counts at the end of a turn, which is what people check first in a coding agent.

## Decision: keep as compact form

Use tool-call-card for details and this as its compact form for long threads. Feed both from the same Span.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
