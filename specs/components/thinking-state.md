# Thinking State

AI working panel with a live timer, searched sources and thinking steps that appear one by one

| | |
| --- | --- |
| Family | [Rails and trails](../../docs/engines/rail.md) |
| Order | 15 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/thinking-state.tsx` |
| Demo at | `src/gallery/demos/thinking-state.tsx` |
| Kernel | `useNow`, `formatDuration`, `Fold`, `useReducedMotion`, `Announce` |
| Compose from | `badge`, `tooltip`, `thinking-loader` |
| Reference | `reference/affectui/references/items/thinking-state-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/thinking-state-clean` with a license |

## How to build it

What the model is doing while people wait: a header with a live timer, then steps as they really happen. Show only events the backend sends; invented steps cost trust. Sources are chips with a count for the rest. When the answer starts, it folds to "Worked for 12s" and stays openable.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] It never shows a step that didn't happen
- [ ] Folding doesn't push the answer around
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter / Space: Collapse or expand the steps (on the header), or show more sources
- Tab: Move through the source links – each shows its tooltip on focus

## Open

- **`stepMs`, `loop` and `onDone`** from the reference are left out on purpose: they belong to a panel that plays steps on a timer. Here a step appears when its event does, and the caller knows when the work is over.
- **Moving the answer:** nothing moves if `status` turns to done in the same update that brings the first words. If the answer starts earlier, folding still pulls it up. The component can't know that.
