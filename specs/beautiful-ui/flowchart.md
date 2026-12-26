# Flowchart (Beautiful UI)

A trigger and a condition on a dotted canvas. The condition reads as a sentence with menus in it: if order flavor is Rocky Road.

| | |
| --- | --- |
| Snapshot in this kit | none – newer than the public mirror, fetch it with the command below |
| Current version | `npm run sync:beautiful -- flowchart` writes `src/beautiful/official/components/primitives/Flowchart.tsx` |
| Closest in affectUI | [Flow Builder](../components/flow-builder.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#flowchart |

## The idea worth taking

Conditions as readable sentences instead of forms.

## Decision: base for the spec

Use its condition row inside flow-builder.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
