# Diff Table (Beautiful UI)

Changes an agent proposes to a table: rows turn red or green one after another, each can be switched off, one button applies the rest.

| | |
| --- | --- |
| Snapshot in this kit | `src/beautiful/diff-table.tsx` |
| Current version | `npm run sync:beautiful -- diff-table` writes `src/beautiful/official/components/primitives/DiffTable.tsx` |
| Closest in affectUI | [Conflict Radar](../components/conflict-radar.md) |
| License | MIT, © Shane Levine – keep `licenses/beautiful-ui-MIT.txt` with the code |
| See it | https://www.beautifului.dev/#diff-table |

## The idea worth taking

Opt-out per row. People accept bulk edits when they can exclude the odd one.

## Decision: keep

Keep. affectUI has nothing for tabular edits; inline-diff is for prose.

## When you use it

- [ ] Demo content and timers are gone: it takes real data through props and has callbacks for every action
- [ ] Colors come from the kit's tokens through `tokens/bridge-beautiful-ui.css`
- [ ] Everything in `docs/definition-of-done.md` holds
