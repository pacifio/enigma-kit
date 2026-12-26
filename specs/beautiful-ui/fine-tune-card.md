# Fine-tune Card (Beautiful UI)

An inspector where the agent moves design values and a person can fix them.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/fine-tune-card.tsx` |
| Current version | `npm run sync:beautiful -- fine-tune-card` writes `src/beautiful/official/components/primitives/FineTuneCard.tsx` |
| Closest in affectUI | none |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#fine-tune-card |

## The idea worth taking

Show agent edits in the same controls a person would use.

## Decision: keep

Keep; affectUI has no counterpart.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
