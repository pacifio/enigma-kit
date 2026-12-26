# Inline Diff

AI edits to prose shown inline – struck and added words you accept or reject one by one, with keys, a popover and undo

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 24 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/inline-diff.tsx` |
| Demo at | `src/gallery/demos/inline-diff.tsx` |
| Kernel | `useRoving`, `useControllable`, `Announce` |
| Compose from | `button`, `popover`, `kbd` |
| Reference | `reference/affectui/references/items/inline-diff-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/inline-diff-clean` with a license |

## How to build it

Edits shown inside the prose, struck and added words side by side, each to accept or reject. Diff by words, then merge changes with only a space between them, or the text turns into confetti. Keep the decisions as a map over the segments and derive the text from it; undo is then one step back in the map. Keys: next, previous, accept, reject.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Accept all and reject all give exactly the suggested and the original text
- [ ] Added and removed differ by more than color
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab / Shift+Tab: Move between pending changes
- ‹ / ›: Toolbar arrows: highlight the previous / next pending change (wrapping around) and open its popover
- Y / Enter: Accept the focused change and move to the next one
- N / Backspace: Reject the focused change and move to the next one
- Esc: Leave the change or clear the arrow highlight

## Open

- **No `changes` prop and no ref handle.** Two texts in, decisions out covers both; `diffWords` and `decidedText` are exported for a server or for counting. `decisions` can be controlled instead of `accept(index)`.
- **Tab goes to the changes once, arrow keys move between them**, unlike the reference, where Tab stops at each. Nine changes would be nine stops, and the kit has one per list.
- **Dropped words disappear at once** instead of shrinking away: the text would re-wrap on every frame. The words that stay fade out of their tint.
- **A removal can start at the full stop before it** ("sum[. Before, … rounded]."). Correct, but a person would mark the sentence instead.
