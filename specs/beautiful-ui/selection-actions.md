# Selection Actions (Beautiful UI)

Select a passage and a small bar offers explain, improve, shorten, tone, or your own words.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/selection-actions.tsx` |
| Current version | `npm run sync:beautiful -- selection-actions` writes `src/beautiful/official/components/primitives/SelectionActions.tsx` |
| Closest in affectUI | [Inline Diff](../components/inline-diff.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#selection-actions |

## The idea worth taking

The free-text field comes first in the bar.

## Decision: keep

Keep as the way in and show the result with inline-diff. It needs the iconoir-react package.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
