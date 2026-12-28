# Gooey Button

A round button that lets go of a small card like a drop: it stretches, tears off and grows, and melts back when the pointer leaves

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Origin | Added by this kit in 1.0.1. The effect is after [Skiper UI](https://skiper-ui.com)'s Skiper 46, written anew without Framer Motion |
| File | `src/components/ui/gooey-button.tsx` |
| Demo | `src/gallery/demos/gooey-button.tsx` |
| Kernel | `Style`, `useControllable`, `useSize` |
| Compose from | – |

## The idea

For the corner of a screen: a status that is one glyph until somebody wants to know more. The card visibly comes out of the button, so nobody has to ask what it belongs to. One layer has only the two shapes, and a filter melts them where they touch. The button and the content stand on top of it and stay sharp. It is dark in both themes.

## States to design

- Closed, on its way, open, on its way back, and turned around halfway
- Above and below the button, lined up at the start, the middle and the end
- One word on the card, and several lines
- Opened by a pointer, by a tap, by the keyboard and from outside
- Reduced motion: the card is there or it isn't

## Done when

- [x] The drop travels first and grows then, and shrinks first on the way back
- [x] The pointer gets from the button to the card without closing it
- [x] Enter, Space and a tap open and close it. Escape closes only this, and brings the focus back
- [x] What is closed can't be reached with Tab
- [x] The text never goes through the filter
- [x] Everything in `docs/definition-of-done.md` holds, except what "Open" names

## Open

- It doesn't flip when there is no room: `side` and `align` say where it goes. The card is not in the top layer, because the filter has to hold both shapes in one box, so an `overflow: hidden` around it cuts it.
- The closed card still takes room for scrolling. At the very bottom of a page use `side="top"`.
- For a menu or a form take Popover or Dropdown Menu. This is for something to read.
