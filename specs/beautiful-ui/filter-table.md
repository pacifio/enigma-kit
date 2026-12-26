# Filter Table (Beautiful UI)

Status chips with counts above a small table; choosing one reorganizes the rows.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/filter-table.tsx` |
| Current version | `npm run sync:beautiful -- filter-table` writes `src/beautiful/official/components/primitives/FilterTable.tsx` |
| Closest in affectUI | [Filter Menu](../components/filter-menu.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#filter-table |

## The idea worth taking

Counts on the filters, always for the current data.

## Decision: keep

Keep for tables with one obvious filter; filter-menu for several.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
