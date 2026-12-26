# Data Table

Spreadsheet-style table: select cells and ranges, edit in place, copy and paste, undo and sort

| | |
| --- | --- |
| Family | [Tables and grids](../../docs/engines/table.md) |
| Order | 63 of 174, wave 2 |
| Size | XL |
| Build at | `src/components/ui/data-table.tsx` |
| Demo at | `src/gallery/demos/data-table.tsx` |
| Kernel | `useRoving`, `useDrag`, `useControllable`, `Announce` |
| Compose from | `checkbox`, `badge`, `button`, `context-menu`, `text-field`, `select` |
| Reference | `reference/affectui/references/items/data-table-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/data-table-clean` with a license |

## How to build it

An editable grid. Separate three things: the data, the selection (anchor and focus cell) and the edit in progress. Copy and paste speak tab-separated text so spreadsheets work both ways. Every change is an operation with an inverse, which gives you undo. Use role grid with one tab stop. Virtualize rows above a few hundred.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Pasting a 3×4 block from a spreadsheet lands in 3×4 cells
- [ ] Undo covers edit, paste, clear, add and delete
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Arrow keys: Move the active cell
- Shift / Arrow keys: Grow the selected range
- ⌘ / Ctrl / Arrow keys: Jump to the first or last row or column
- Tab: Move to the next cell, Shift + Tab to the previous one
- Enter / F2: Edit the active cell; Enter saves and moves down
- Any character: Start editing with that character
- Escape: Cancel an edit or collapse the range
- Delete / Backspace: Clear the selected cells
- ⌘ / Ctrl / C / X / V: Copy, cut and paste – works with Excel and Google Sheets
- ⌘ / Ctrl / Z: Undo, add Shift to redo
- ⌘ / Ctrl / A: Select every cell

## Open

- **Calculation row** at the foot (sum, average, count by column): left out of the first version.
- **Columns** can't be resized, moved, renamed, added or hidden by the person. The app decides them.
- **Tab** saves and goes to the next cell only while a cell is edited. Otherwise it leaves the table, because a table is one tab stop in this kit. The reference moves the cell with it.
- **Paste** has no entry in the context menu, since reading the clipboard asks for a permission. The keyboard works. On a phone there is no way to paste a block.
- **Marking a range** works with mouse and keyboard, not with a finger. A block that is pasted over a larger range is not repeated; only a single value fills it.
- **The narrow layout** copies, pastes and marks only the four columns it shows. "All columns" brings back the others.
- **Undo** knows the changes made in the table and keeps the last 100. If the app changes the same cell in between, undo writes the older value over it. If the app refuses a change, it stays in the list.
- **Saving** has no state per cell. `error` is one sentence for the whole table.
- **Dates and formulas** have no kind of their own. A date is text and sorts right only as 2026-03-14.
- **`1,234` pastes as 1234** and `1.234` as 1.234, also from a spreadsheet set to German. `1.234,50` and `12,5` are understood.
- Tried in Chrome only. Safari, Firefox and a screen reader are still to be tried.
