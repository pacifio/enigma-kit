# Task Plan (Beautiful UI)

A plan you approve that then turns into the running view, with an approval inside a step and a one-line summary at the end.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- task-rows-plan` writes `src/beautiful/official/components/primitives/TaskRowsPlan.tsx` |
| Closest in affectUI | [Agent Plan](../components/agent-plan.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#task-rows-plan |

## The idea worth taking

The same card from draft to done. Every step has two texts, one before ("Send order") and one while it happens ("Sending order").

## Decision: base for the spec

Take that pair of texts into agent-plan's data and keep one component.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
