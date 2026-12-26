# Agent Screen (Beautiful UI)

The agent's screen as a picture you can open, with teaching a task and recording it.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- agent-screen` writes `src/beautiful/official/components/primitives/AgentScreen.tsx` |
| Closest in affectUI | [Computer Use](../components/computer-use.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#agent-screen |

## The idea worth taking

"teach a task" by doing it once while it records.

## Decision: fold into computer-use

Fold open, teach and record into computer-use.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
