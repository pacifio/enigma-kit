# Chat (Beautiful UI)

A small chat panel with tabs, replies that name the steps they took, and a composer.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/chat.tsx` |
| Current version | `npm run sync:beautiful -- chat-composer` writes `src/beautiful/official/components/primitives/ChatComposer.tsx` |
| Closest in affectUI | [Collaboration Stream](../components/collaboration-stream.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#chat-composer |

## The idea worth taking

Step names with their time as the reply's subheadings.

## Decision: example only

Read it as an example. Build your chat from response-stream, thinking-state and chat-composer.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
