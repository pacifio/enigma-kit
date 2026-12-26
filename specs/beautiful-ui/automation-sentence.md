# Automation Sentence (Beautiful UI)

An automation written as one sentence with editable tags: when a review lands, mentioning melted, then …, with ghost text you accept with Tab.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- automation-sentence` writes `src/beautiful/official/components/primitives/AutomationSentence.tsx` |
| Closest in affectUI | [Flow Builder](../components/flow-builder.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#automation-sentence |

## The idea worth taking

Natural language on the outside, structured data underneath.

## Decision: keep

Keep as the quick way to create an automation; flow-builder is for editing longer ones.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
