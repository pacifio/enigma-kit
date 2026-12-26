# Parallel Attempts

An agent tries the same task several ways at once and the best one wins – every attempt races as a row with its model and live bar, gets a score, and the best is picked

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 37 of 174, wave 2 |
| Size | M |
| Build at | `src/components/ui/parallel-attempts.tsx` |
| Demo at | `src/gallery/demos/parallel-attempts.tsx` |
| Kernel | `useNow`, `formatCost`, `formatDuration`, `formatPercent`, `useGlide` |
| Compose from | `badge`, `button` |
| Reference | `reference/affectui/references/items/parallel-attempts-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/parallel-attempts-clean` with a license |

## How to build it

The same task tried several ways, each a row with model, live bar, then a score. Rows keep their order while they race; the best is marked, not moved. "Use this one" can override the score. A failed attempt keeps its bar at the point where it stopped and says why.

## States to design

- `status`: running, done, failed
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] The pick can be changed until it is used
- [ ] Total cost covers the attempts that lost
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the finished attempts' "Use this one" buttons
- Enter / Space: Uses the focused attempt

## Open

- No "Try again" when none of them worked. The spec doesn't ask for one, and starting again is a new set of attempts.
- Picking works with toggle buttons (`aria-pressed`), not radio buttons, because the rows of failed attempts in the same list open their error.
- Once one is in use, that is final here. Taking it back is up to the page.
