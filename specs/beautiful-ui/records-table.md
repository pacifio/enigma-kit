# Records Table (Beautiful UI)

A CRM grid with tags, sorting, a sticky first column, selection and a footer that calculates.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/records-table.tsx` |
| Current version | `npm run sync:beautiful -- records-table` writes `src/beautiful/official/components/primitives/RecordsTable.tsx` |
| Closest in affectUI | [Data Table](../components/data-table.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#records-table |

## The idea worth taking

The calculation row at the foot, one per column.

## Decision: base for the spec

Use it as the starting point for data-table and add editing, ranges and undo. Its styles live in the .records-* rules of the stylesheet.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
