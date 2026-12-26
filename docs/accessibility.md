# Accessibility

People supervise agents for hours, often while doing something else. What helps someone with a screen reader also helps someone who glances at the page every ten minutes.

## Which pattern

| It is | Roles | Keys |
| --- | --- | --- |
| A list of things with actions | `ul`, a `button` per row with `aria-expanded` | Tab through rows and buttons |
| A long list to move through | `ul` with `useRoving` | One tab stop. Up, Down, Home, End, Enter |
| A tree | `tree`, `treeitem`, `aria-level`, `aria-expanded` | Up and Down move. Right opens, then goes to the first child. Left closes, then goes to the parent |
| Rows that fold and have columns | `treegrid`, `row`, `gridcell` | Same as a tree |
| A table | `table`. `grid` only if cells are selected or edited | In a grid, all four arrows |
| Tabs, a segmented switch | Use `segmented-control-clean` or `tablist` | Left and Right. Tab leaves |
| A field with suggestions | `combobox` with `aria-activedescendant` | Focus stays in the field |
| A slider, a threshold | `slider` with `aria-valuetext` in words | Arrows one step, Shift or Page keys ten |
| A dialog | `dialog-clean` | Escape closes. Focus goes back to what opened it |
| A diagram | The cards are a list or tree, the lines are hidden | Whatever the list or tree uses |
| A chart | Focusable points with their value as a name, or a table below | Left and Right between points |

`src/components/ui/agent-tree.tsx` and `trace-waterfall.tsx` implement the tree and the treegrid.

## Focus

- Shown with `:focus-visible`: `outline: 2px solid var(--ds-focus)`, 2px away, or 2px inside when a scrolling box would cut it off.
- **It never moves on its own.** A new approval doesn't grab it. It moves after something the person did: a dialog they opened, a row they removed.
- **When the focused thing goes away**, focus goes to the next one, or to the heading above.
- Folded content can't be focused. `Fold` sets `inert`; use it for your own hidden parts too.
- Letters and numbers as shortcuts work only inside the component that has focus, and never while someone types.

## Announcements

- Use `<Announce>`. It waits until things calm down and says nothing on the first render.
- Say states in a sentence: "2 running, 1 needs you". Never a clock, a percentage that ticks, or text that is still arriving.
- An error next to its button is `role="alert"`. That is the only thing allowed to interrupt.
- Finished text is announced once, when it is complete.

## Names

- An icon button has an `aria-label` that names its target: "Undo price change", not "Undo".
- Decorative glyphs are hidden. A glyph that is the only sign of a state needs a `title`.
- The label a person sees is part of the name a screen reader says, or voice control can't find it.

## Color and size

- 4.5:1 for text, also on hover and on tinted backgrounds. 3:1 for focus rings, and for shapes that carry meaning on their own.
- `--ds-placeholder` fails that on purpose. Never put information in it.
- 24px is the smallest target, 32px or more with a finger: `@media (pointer: coarse)`.
- It still works at 200% zoom. That is what the narrow layout is for.
- In Windows high contrast mode, shadows and backgrounds disappear. Give cards `outline: 1px solid transparent`, which becomes visible there.

## Try it

1. Put the mouse away and do the main thing with the keyboard.
2. Turn on VoiceOver or NVDA and listen to one run from start to end. If you hear about it more than once every few seconds, it is too much.
3. Turn on reduced motion and see if you still notice what changed.
4. Look at a picture of it in gray. Can you still tell failed from done?
