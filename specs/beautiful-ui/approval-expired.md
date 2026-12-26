# Expired Approval (Beautiful UI)

What happens to a request nobody answered: it waits, counts down, lapses, and offers exactly one way on, asking again. Also covers timed out, failed and approved.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- approval-expired` writes `src/beautiful/official/components/primitives/ApprovalExpired.tsx` |
| Closest in affectUI | [Approval Card](../components/approval-card.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#approval-expired |

## The idea worth taking

Expiry is a designed state with its own words, not a disabled button.

## Decision: fold into approval-card

Fold these five states into approval-card. The worked example in this kit already has them.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
