# Nav Panel

The left side of an app: search, folding groups with titles that stay, and a highlight that flows from place to place

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Origin | Added by this kit, for the frame around the agent components |
| File | `src/components/ui/nav-panel.tsx` |
| Demo | `src/gallery/demos/nav-panel.tsx` |
| Kernel | `useRoving`, `rankBy`, `Marked`, `Fold`, `useControllable` |
| Compose from | `scroll-fade`, `text-field`, `kbd` |

## The idea

Most of an app is reached from its left side, so it is the part people look at most and designers least. Two highlights lie under the rows: a faint one flows after the pointer, a firm one after the current place. The edge in front arrives first, so they stretch on the way like a drop. Titles stay while their rows run out under them. There is no scroll bar; the fade at the bottom says that there is more.

## States to design

- Nothing chosen yet
- Rows without a group title, such as an overview at the top
- The current place inside a folded group: a dot on its title
- Searching: one list, best match first, with the group at the end of each row
- Nothing found
- Hundreds of rows
- Names that are too long

## Done when

- [x] Moving the pointer over the list renders nothing
- [x] The highlight glides when the person goes somewhere, and just follows when a group folds
- [x] Every row is reached with the arrow keys, and the list is one tab stop
- [x] A link opens in a new tab with ⌘ or Ctrl
- [x] Everything in `docs/definition-of-done.md` holds, except what "Open" names

## Keyboard

- /: to the search, from anywhere on the page
- Down in the search: the first row. Up on the first row: back to the search
- Up, Down, Home, End: through the rows
- Enter in the search: the best match
- Escape: empties the search

## Open

- It has no rail of icons. For a menu with few places and icons, use the sidebars in `src/blocks/`.
- More than about 2,000 rows need windowing, which is missing.
