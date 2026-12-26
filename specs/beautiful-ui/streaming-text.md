# Streaming Text (Beautiful UI)

An answer that streams with source chips inside the sentence, actions under it and follow-up questions.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/streaming-text.tsx` |
| Current version | `npm run sync:beautiful -- streaming-text` writes `src/beautiful/official/components/primitives/StreamingText.tsx` |
| Closest in affectUI | [AI Answer](../components/ai-answer.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#streaming-text |

## The idea worth taking

The blurred tail on the last few characters, which makes uneven streaming look smooth.

## Decision: base for the spec

Combine with ai-answer: its structure, this tail. Feed it from useWordStream instead of a demo script.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
