# Decision Card

An agent's question, asked the way Claude asks one – its own card above the chat composer with numbered options, Approve / Decline, previews and a row for your own words

| | |
| --- | --- |
| Family | [Asking a person](../../docs/engines/ask.md) |
| Order | 21 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/decision-card.tsx` |
| Demo at | `src/gallery/demos/decision-card.tsx` |
| Kernel | `useControllable`, `useRoving`, `Fold` |
| Compose from | `button`, `kbd`, `text-field`, `badge` |
| Reference | `reference/affectui/references/items/decision-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/decision-card-clean` with a license |

## How to build it

A question above the composer with numbered answers, 1 to 4 on the keyboard, and a row for your own words. Number keys work only when focus is not in a text field. Several questions queue behind a count. "Later" folds it to one line that stays until answered. The answer goes into the thread as a message, so the history makes sense later.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Typing "2" in the composer never answers the card
- [ ] The recommended option is labelled, not only first
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- 1 / – / 5: Answer with that row at once; the next number goes into the field
- Home / End: First or last row
- ↑ / ↓: Move between the rows (← → on tiles); ↓ from the last row goes into the field, ↑ from an empty field back
- Enter / Space: Answer with the row in focus; in the field, Enter sends your own words
- Esc: Later – folds the card to one line

## Open

- No side by side tiles for options with pictures. A `preview` sits under its option instead.
- No separate Approve / Decline kind. Use approval-card, or two options.
- No limit on the number of options. Up to nine have a number key, two to five are meant.
- After the last answer, moving the focus to the composer is up to the caller, in `onAnswer`.
