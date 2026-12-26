# Toaster

Calm toasts from anywhere – a stack that fans out on hover, promise toasts that morph from spinner to check, swipe to dismiss

| | |
| --- | --- |
| Family | [Card decks](../../docs/engines/deck.md) |
| Order | 18 of 174, wave 1 |
| Size | L |
| Build at | `src/components/ui/toaster.tsx` |
| Demo at | `src/gallery/demos/toaster.tsx` |
| Kernel | `useGlide`, `useReducedMotion`, `Announce`, `useDrag` |
| Compose from | `button`, `spinner` |
| Reference | `reference/affectui/references/items/toaster-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/toaster-clean` with a license |

## How to build it

Messages from anywhere through one function. Keep a store outside React; the component only renders it. At most three are visible, the rest wait. Timers stop on hover, focus and in a hidden tab. A promise toast changes from working to done in place. Errors stay until closed, and an action (Undo) never lives only in a toast that disappears.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Calling it before the component mounts still works
- [ ] Screen readers hear each toast once
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- F8: Moves focus to the newest toast and fans the stack out
- Tab: Goes from toast to toast, through their action and close buttons
- Esc: Closes the focused toast (or the newest) and moves focus to the next one; focus returns where it was after the last

## Open

- **A modal dialog opened after a toast covers it.** The stack is in the top layer, but a dialog that opens later is above it and makes the rest of the page inert until it closes. The message is still read out.
- **No `icon`, `offset`, `gap`, `hairline` or `closeButton`.** The five kinds carry their glyph, and the close button is always there because it is the only way out for errors.
- **A toast with an action stays until it is closed**, unless it is given a `duration`. Whether the action can also be found somewhere that lasts is up to the app; the component can't know.
- **Swiping is for touch and pen.** With a mouse, dragging marks the text, so an error message can be copied.
- **`stackPlaces` belongs into the kernel** once the second deck uses it.
