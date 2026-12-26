# Combobox

Pick one or many from a searchable, grouped list – chips with avatars, highlighted matches, create-on-the-fly and full keyboard support

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 30 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/combobox.tsx` |
| Demo at | `src/gallery/demos/combobox.tsx` |
| Kernel | `useControllable`, `useRoving`, `Announce` |
| Compose from | `text-field`, `popover`, `badge`, `avatar`, `checkbox` |
| Reference | `reference/affectui/references/items/combobox-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/combobox-clean` with a license |

## How to build it

Search, pick one or many, create what's missing. Follow the ARIA combobox pattern: focus stays in the input, aria-activedescendant moves. Rank matches at the start of a word first and mark them. Async search keeps the old results until new ones arrive. Backspace in an empty field selects the last chip, a second one removes it.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Results that arrive late never replace newer ones
- [ ] "Create 'x'" doesn't appear when x exists
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↑ / ↓: Open the list, then move between rows
- ↵: Pick or unpick the active row (or create)
- ⌫: In the empty field: highlight the last chip, press again to remove it
- Esc: Close the list; when closed, clear the typed text
- Tab: Close the list and move on

## Open

- Chosen ones wrap and scroll after five lines instead of folding into "+3" on one line. Folding hides what someone picked and needs a second list to remove things from.
- 60 rows are drawn at first and more while scrolling. That is not true virtualization: after scrolling through 5,000 results all of them are in the page.
- No `name`, so a plain HTML form doesn't submit the value by itself. The app holds the value.
- On touch screens the list opens at the field, not as a sheet from the bottom.
