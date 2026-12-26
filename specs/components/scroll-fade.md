# Scroll Fade

A scrolling box whose content runs out at the edges, for as long as there is more behind them

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Origin | Added by this kit, for the frame around the agent components |
| File | `src/components/ui/scroll-fade.tsx` |
| Demo | `src/gallery/demos/scroll-fade.tsx` |
| Kernel | `useScrollEdges` |
| Compose from | `scroll-area`, `linear-fade` |

## The idea

A list that is cut off in the middle of a row looks broken, and a line above it looks like a wall. Here the content runs out, and only while something is hidden behind that edge. With the color of the ground the fade is painted over the content, so the browser only slides the content along. Without it the content is masked, for a ground that isn't one color.

## States to design

- Nothing to scroll: no fade at all
- At the start, in the middle, at the end
- Down and sideways
- With the slim scroll bar and without one
- Content that grows or folds while it is open

## Done when

- [x] An edge fades only while there is more behind it
- [x] The ends come and go smoothly, and at once with reduced motion
- [x] It is a tab stop only while it scrolls
- [x] Everything in `docs/definition-of-done.md` holds, except what "Open" names

## Keyboard

- Tab: into the box while it scrolls, then arrow keys, Page Up and Page Down

## Open

- The fade also covers the slim scroll bar at the edges.
