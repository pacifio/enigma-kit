# Memory Panel

What the assistant remembers about you, grouped and editable – a master switch, category filters, and on every memory edit in place, pause or forget with Undo on the tray

| | |
| --- | --- |
| Family | [Row lists](../../docs/engines/rows.md) |
| Order | 12 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/memory-panel.tsx` |
| Demo at | `src/gallery/demos/memory-panel.tsx` |
| Kernel | `useGlide`, `useControllable`, `Announce` |
| Compose from | `switch`, `segmented-control`, `button`, `text-area`, `badge`, `scroll-area` |
| Reference | `reference/affectui/references/items/memory-panel-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/memory-panel-clean` with a license |

## How to build it

What the assistant remembers, in groups, each entry editable, pausable, forgettable. Forgetting shows Undo for a while and only then calls the backend. The switch on top stops use without deleting anything, and says so. Every entry shows where and when it was learned.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Undo restores the entry at its old place
- [ ] "Off" and "deleted" can't be confused
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Switch, the selected category chip, search, then each memory's Edit, Pause and Forget, New memory and the last-row button
- ← / →: Move between category chips (and between categories of a new memory)
- Enter: Saves an edited or new memory (Shift + Enter for a line break)
- Esc: Cancels editing, closes New memory or the search field

## Open

- No "New memory" and no search field. The way to build it doesn't name them, and the reference's add form needs a rule for who sets the source.
- Edit, Pause and Forget sit in the open row, not as icons on every closed one: the family shows one action per row at most.
- Undo is in the place of the forgotten entry, not in a tray at the bottom. Long groups show five rows and a count instead of scrolling in a box of their own, so `scroll-area` isn't used.
- The time for Undo doesn't stand still while someone points at it or has the focus on it.
- `onForget` runs only when the time for Undo is over (8 seconds, `undoFor`) or the panel goes away. If the browser tab is closed before that, it is probably never called and the entry is still there next time. A product that has to be sure should mark it as forgotten on its server first.
