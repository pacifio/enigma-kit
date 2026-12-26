# Away Summary

The “While you were away” card for a chat thread – how long you were gone, what needs you, what failed and what's done, with one action per row

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 8 of 174, wave 1 |
| Size | S |
| Build at | `src/components/ui/away-summary.tsx` |
| Demo at | `src/gallery/demos/away-summary.tsx` |
| Kernel | `formatDuration`, `Fold`, `useControllable` |
| Compose from | `button` |
| Reference | `reference/affectui/references/items/away-summary-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/away-summary-clean` with a license |

## How to build it

A card that appears in a thread after an absence: how long, what needs you, what failed, what is done, one action per row. Show at most a few rows and a count. Dismissing folds it into a thin divider that can be opened again. Decide in one place what counts as away, and store that it was seen.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] It does not appear for a two-minute break
- [ ] After dismissing it the thread doesn't jump
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Through the row actions in list order, then Show more and Got it
- Enter / Space: Runs the focused action; on Got it the card folds and focus moves to the divider; on the divider it opens again
- Esc: Inside the card: fold it – focus lands on the divider, and opening again brings it back to the action you left from (else the first action)
- Enter: On Show more: the rows grow open and focus moves to the first new row's action, so Tab reads on from there; Show less keeps focus on the button

## Open

- The rows don't open. A long title or detail ends in an ellipsis with the whole text in a hover title; on touch it is whole only behind Review or Open.
- No "Show less" and no counts in the header: the rows already carry the words, and the kit doesn't put a count next to what it counts.
- The absence can only be given as a duration ("2h 14m"), not as a clock time ("since 9:40").
