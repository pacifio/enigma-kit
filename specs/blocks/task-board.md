# Task Board

Kanban board with drag and drop, quick add, a detail panel, search, label filters and a compact view

| | |
| --- | --- |
| Family | [Boards and moving cards](../../docs/engines/board.md) |
| Order | 155 of 174, wave 5 |
| Size | XL |
| Build at | `src/blocks/task-board.tsx` |
| Demo at | `src/gallery/demos/task-board.tsx` |
| Kernel | `useDrag`, `useGlide`, `useRoving`, `useControllable`, `Announce` |
| Compose from | `card`, `badge`, `avatar`, `text-field`, `dialog`, `dropdown-menu`, `segmented-control` |
| Reference | `reference/affectui/references/items/task-board-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/task-board-clean` with a license |

## How to build it

A kanban board. Order inside a column needs a stable rank: use fractional keys so a move updates one task, not a hundred. Dragging has a keyboard twin (pick up, arrows, drop) that is announced. Columns scroll on their own and the page doesn't. Quick add stays open for the next one.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Two people moving tasks at once ends in one order
- [ ] A dropped card can be undone
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Move through the toolbar, columns and cards; inside the open panel, Tab stays in the panel
- Enter / Space: Open the focused card in the detail panel
- ↑ / ↓: On the filter button: open the label menu; in the menu: move between labels, Home and End jump to the ends
- ← / →: In the panel's status and priority: pick the previous or next one – this moves the card to another column without dragging
- Enter: In a new task: add it and put focus on the new card
- Escape: Close the menu or the detail panel and return focus to its button or card, or cancel a new task and return to its +

## Open

- Two people at once: the block sorts by `rank`, then `id`, so every screen ends in the same order. When both edit the same field of one task, the last one your server takes wins; the block doesn't merge texts.
- Undo covers moves and edits. Adding and deleting aren't in it: a deleted task would come back with a new id. Deleting asks first instead.
- A drag scrolls the column and the board at their edges only while the pointer moves, not while it rests there. The kernel's `useDrag` reports movements only.
- On a phone the columns stay side by side and snap, with the edge of the next one in sight, instead of becoming tabs: a card has to be able to reach the next column.
- Columns with more than 50 cards show the first 50 and "more" (`max`). They aren't windowed, so thousands should be paged by the server.
- Not built from the reference: the star, the breadcrumb (put one above it), estimates and subtasks (`note` holds a line of text), a pull request (use `renderDetail`), and columns that can be added, renamed or moved.
- The panel is the kit's dialog in the middle of the page (a sheet on a phone), not a drawer from the side. There is no drawer in the kit.
