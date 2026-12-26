# App Shell

A panel beside a raised page: round at the top, straight at the bottom until the page ends. The panel becomes a drawer in a narrow box

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Origin | Added by this kit, for the frame around the agent components |
| File | `src/components/ui/app-shell.tsx` |
| Demo | `src/gallery/demos/app-shell.tsx` |
| Kernel | `useSize`, `useControllable` |
| Compose from | `icon-button`, `linear-fade` |

## The idea

The frame decides how expensive an app feels. The page is a sheet that lies on the same ground as the panel. Its rounded top stays while the content scrolls under the bar and runs out there. At the bottom the window cuts the sheet straight, which says that there is more; the lower corners come up with the end of the page. All of that is layout: the frame clips the top, the bottom belongs to the scrolled sheet, and no code listens to the scrolling.

## States to design

- Wide: panel and page side by side
- Narrow: the panel is a drawer, open and closed
- A page shorter than the box: a sheet with four corners
- In the middle of a long page: straight at the bottom
- At its end: the lower corners and the gap below
- A new page

## Done when

- [x] Scrolling renders nothing
- [x] The lower corners show only at the end of the page
- [x] It asks how wide its own box is, not the screen
- [x] What is behind the open drawer can't be reached
- [x] Closing the drawer brings the focus back to its button
- [x] A new `pageKey` starts at the top and closes the drawer
- [x] Everything in `docs/definition-of-done.md` holds, except what "Open" names

## Keyboard

- Escape: closes the drawer

## Open

- The drawer can't be swiped shut.
- The width of the panel can't be dragged.
