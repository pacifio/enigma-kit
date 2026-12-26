# Agent Plan

An agent's step-by-step plan to review before it runs – rename, drag to reorder, remove or add steps, then watch each one run with live timers and retry from a failed step

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 16 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/agent-plan.tsx` |
| Demo at | `src/gallery/demos/agent-plan.tsx` |
| Kernel | `useGlide`, `useDrag`, `useRoving`, `Fold`, `useNow`, `formatDuration` |
| Compose from | `button`, `badge`, `checkbox` |
| Reference | `reference/affectui/references/items/agent-plan-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-plan-clean` with a license |

## How to build it

The same list in two lives: editable before it runs, live while it runs. In review, rename inline, reorder by drag or with Alt and arrows, remove with undo. On Run the handles fade and the numbers become status glyphs in the same spot. A failed step offers Retry from here, and says which later steps will run again.

## States to design

- `status`: draft, running, done
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Switching from draft to running moves nothing
- [ ] Reordering works from the keyboard and is announced
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves between steps, their remove buttons, the Add step field and the actions
- ↑ / ↓: Moves focus to the previous or next step
- Alt / ↑ / ↓: Moves the focused step up or down
- Enter: Renames the focused step; Enter again saves. In Add step: adds the step at the end and keeps the field ready for the next one
- Esc: Cancels a rename
- Delete: Removes the focused step

## Open

- **Dragging doesn't scroll** a plan that is longer than its card (440px). Alt with the arrow keys does, because the focus scrolls along.
- **Undo** goes back one removal, not a history. Renaming and moving are undone by doing them again.
- **Checkbox** is listed under "Compose from" but not used: the idea has no choice between steps, only removing them.
- **`doing` can be longer than `title`** and wrap onto a second line. That is the one way a row can still change its height while it runs; pressing Run itself moves nothing.
