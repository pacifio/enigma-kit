# Search (Beautiful UI)

A search list that filters as you type and has a proper empty state.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/search.tsx` |
| Current version | `npm run sync:beautiful -- search` writes `src/beautiful/official/components/primitives/SearchList.tsx` |
| Closest in affectUI | [Command Menu](../components/command-menu.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#search |

## The idea worth taking

The empty state offers something to do.

## Decision: choose one

Build command-menu and use this only for a small inline search.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
