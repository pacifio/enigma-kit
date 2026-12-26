# Model Picker

The model menu of an AI chat – point at a model and its speed, quality and cost bars fill, switch on extended thinking and its effort unfolds, with first-token time and price

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 32 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/model-picker.tsx` |
| Demo at | `src/gallery/demos/model-picker.tsx` |
| Kernel | `useControllable`, `useRoving`, `formatDuration`, `Fold` |
| Compose from | `popover`, `badge`, `switch`, `segmented-control` |
| Reference | `reference/affectui/references/items/model-picker-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/model-picker-clean` with a license |

## How to build it

A menu of models where pointing at one fills three small meters: speed, quality, cost. The meters live in one fixed place and glide between values, so comparing is moving the pointer up and down. Thinking and its effort are settings of the choice, not another menu. Facts come from your model list; print the date they were checked.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Meters have numbers or words next to them
- [ ] The menu fits above a composer at the bottom of the screen
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Enter / Space / ↓: On the trigger: opens the menu and moves into the model list
- ↑ / ↓ / Home / End: In the list: moves between models – the last row follows
- Enter / Space: In the list: picks the model and closes the menu
- Tab: From the list to Extended thinking, Effort and Web search
- ← / →: In Effort: Low, Medium, High
- Esc: Closes the menu and returns to the trigger

## Open

- The time to the first word is only shown where it was measured. The reference multiplies it by a fixed factor per effort; here `thinkingMs` has the numbers, and without them it says "Slower while thinking".
- The meters stand still when the effort changes. Only the time next to them does.
- Numbers swap without rolling, because they change with every movement of the pointer.
- No search. From about 30 models on, use the command menu or a combobox.
- The menu's own width is 304px, and with a very low window (under about 300px) the whole menu scrolls and the meters can leave the screen.
