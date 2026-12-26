# Credential Setup (Beautiful UI)

Connect a service by pasting two keys in any order; each lands in the right field because its format gives it away.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- credential-setup` writes `src/beautiful/official/components/primitives/CredentialSetup.tsx` |
| Closest in affectUI | [Integration Settings](../components/integration-settings.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#credential-setup |

## The idea worth taking

Recognize a pasted secret by its prefix and put it where it belongs, and say so.

## Decision: keep

Keep, and use the same recognition in integration-settings. Handle the values as secrets: no logs, no local storage.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
