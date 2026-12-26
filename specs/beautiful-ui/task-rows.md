# Task Rows (Beautiful UI)

Agent tasks as capsules or a list: a state on the left, count and badge on the right, each opening into its parts.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/task-rows.tsx` |
| Current version | `npm run sync:beautiful -- task-rows` writes `src/beautiful/official/components/primitives/TaskRows.tsx` |
| Closest in affectUI | [Agent Inbox](../components/agent-inbox.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#task-rows |

## The idea worth taking

The number inside the ring while it runs (2 of 3), so progress needs no extra bar.

## Decision: base for the spec

Use the list form as the row of agent-inbox and running-now.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
