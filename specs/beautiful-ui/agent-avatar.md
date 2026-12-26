# Agent Avatar (Beautiful UI)

A glass marble generated from the agent's name, in three sizes with idle, working and waiting.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- agent-avatar` writes `src/beautiful/official/components/primitives/AgentAvatar.tsx` |
| Closest in affectUI | [Avatar](../components/avatar.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#agent-avatar |

## The idea worth taking

An orange dot when it waits for you, on the avatar itself.

## Decision: choose one

Choose one identity for agents. This kit uses the pixel mark because it stays clear at 16px. Use marbles only for large profile pages.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
