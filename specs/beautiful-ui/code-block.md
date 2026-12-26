# Code Block (Beautiful UI)

A listing with line numbers and a unified diff view with a switch between them.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/code-block.tsx` |
| Current version | `npm run sync:beautiful -- code-block` writes `src/beautiful/official/components/primitives/CodeBlock.tsx` |
| Closest in affectUI | [Code Block](../components/code-block.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#code-block |

## The idea worth taking

Code and diff in one frame.

## Decision: choose one

affectUI's code-block is free, highlights and wraps. Use it and add the diff view.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
