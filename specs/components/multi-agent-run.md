# Multi-Agent Run

Several lead agents working on one goal at once, each with its own subagents on a line below it, in a list of fixed height that follows the newest work

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 36 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/multi-agent-run.tsx` |
| Demo at | `src/gallery/demos/multi-agent-run.tsx` |
| Kernel | `useNow`, `Fold`, `StatusGlyph`, `AgentMark`, `formatClock`, `useFollow` |
| Compose from | `badge`, `button`, `scroll-area` |
| Reference | `reference/affectui/references/items/multi-agent-run-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/multi-agent-run-clean` with a license |

## How to build it

Several leads at once, each with its subagents on a short line under it, in a list of fixed height. Follow the newest work only while the reader is at the end. A finished group folds to its result in one line. The footer holds the clock, a few numbers and Stop.

## States to design

- `state`: running, done, stopped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The card never grows
- [ ] Stop says what happens to work in progress
- [ ] Everything in `docs/definition-of-done.md` holds

## Open

- Following doesn't pause for the keyboard: with the focus on a group near the end, new work can push it out of sight. `useFollow` has no way to hold still yet.
- A group that waits says what it asks, but can't be answered here. Use an inbox or an approval card next to it.
- Agents more than one level below a lead are listed under that lead, without showing who started them. For that there is Agent Tree.
