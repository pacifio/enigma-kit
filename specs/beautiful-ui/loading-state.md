# Loading State (Beautiful UI)

A 3×3 pixel grid that brightens cell by cell beside a shimmering word and the elapsed time. Four grid patterns. Same job as thinking-loader, with a clock.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/loading-state.tsx` |
| Current version | `npm run sync:beautiful -- loading-state` writes `src/beautiful/official/components/primitives/LoadingState.tsx` |
| Closest in affectUI | [Thinking Loader](../components/thinking-loader.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#loading-state |

## The idea worth taking

The elapsed time. After about three seconds a counter reassures more than another verb does.

## Decision: choose one

Keep thinking-loader as the default and add an optional elapsed time to it. Use this file only if you prefer the pixel grid everywhere.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
