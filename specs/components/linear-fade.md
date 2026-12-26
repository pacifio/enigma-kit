# Linear Fade

The color of the ground laid over an edge, on any side, so content runs out instead of being cut

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Origin | Added by this kit, for the frame around the agent components |
| File | `src/components/ui/linear-fade.tsx` |
| Demo | `src/gallery/demos/linear-fade.tsx` |
| Kernel | `Style` |
| Compose from | – |

## The idea

One box, one straight gradient from the color of the ground to nothing. It takes no clicks and screen readers don't meet it. Content under it only slides along, which costs nothing. Put it into a positioned box, next to what scrolls, and give it the color the content stands on.

## States to design

- At each of the four sides, also from right to left
- Shown and not shown
- With a solid part, for a title or a bar that stands on it
- More contrast wanted: nothing at all

## Done when

- [x] It is a single element without blur, filter or mask
- [x] It fades in and out by opacity alone
- [x] Everything in `docs/definition-of-done.md` holds, except what "Open" names

## Open

- It needs to know the color of the ground. On a picture take `scroll-fade`, which can mask.
