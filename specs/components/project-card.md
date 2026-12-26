# Project Card

A two-line project summary that quietly unfolds on hover – a progress ring with one segment per subtask, a people filter and a status picker, all linked by hover

| | |
| --- | --- |
| Family | [One-off scenes](../../docs/engines/stage.md) |
| Order | 115 of 174, wave 3 |
| Size | M |
| Build at | `src/components/ui/project-card.tsx` |
| Demo at | `src/gallery/demos/project-card.tsx` |
| Kernel | `Fold`, `useControllable`, `formatPercent`, `StatusGlyph` |
| Compose from | `badge`, `avatar`, `dropdown-menu`, `card` |
| Reference | `reference/affectui/references/items/project-card-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/project-card-clean` with a license |

## How to build it

A project in two lines that opens on hover, tap or key. The ring has one segment per subtask, so finished work is countable. Filtering by person dims other subtasks in the ring and in the list. Opening overlays what is below instead of pushing it.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Works the same on touch
- [ ] The ring's meaning is in its label: "3 of 7 done"
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter / Space: On the card: opens or closes it
- Tab: Through the status, the people, the subtasks and the action
- Space: On a subtask: ticks or unticks it. On a person: keeps or releases their filter. On the status: unfolds the options
- Esc: Closes the status options first, then the card

## Open

- With more than 24 subtasks the pieces of the ring can't be told apart, so it becomes one arc for what is done. The label still counts.
- The link between a row and its piece of the ring goes one way: pointing at the ring opens the card like the rest of the head.
- The status options open as a menu over the card, not unfolded in place as in the reference. That is what `dropdown-menu` does, and Escape closes it first as well.
- Only one card is open at a time by hand (a press outside closes the others). Cards opened through `open` are the caller's to close.
