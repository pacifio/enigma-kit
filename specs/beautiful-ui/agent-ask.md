# Agent Ask (Beautiful UI)

The agent asks for one missing connection and shows the evidence for why: the messages it could not act on. Further requests wait behind, visible as a stack.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- agent-ask` writes `src/beautiful/official/components/primitives/AgentAsk.tsx` |
| Closest in affectUI | [Permission Request](../components/permission-request.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#agent-ask |

## The idea worth taking

Proof first. "38 links in #design this month" persuades better than a permission name.

## Decision: keep

Keep it next to permission-request. That one is about a right for the current step, this one about setup that pays off later.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
