# Code Tabs

One thing written in several ways, with one copy button. Switching glides to the next height, long code opens on demand

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Origin | Added by this kit, for the frame around the agent components |
| File | `src/components/ui/code-tabs.tsx` |
| Demo | `src/gallery/demos/code-tabs.tsx` |
| Kernel | `useMorph`, `usePassed`, `useControllable` |
| Compose from | `code-block`, `segmented-control`, `icon-button`, `button`, `linear-fade` |

## The idea

The same thing often exists in several ways: a command per package manager, React and HTML, a request and its answer. The panel keeps its place and glides to the height of the next piece. Long code starts short, runs out at the bottom and opens on demand.

## States to design

- One tab: its name instead of a switch
- Short code, long code, opened
- Copied, and a browser that doesn't allow copying
- Lines wider than the panel

## Done when

- [x] Copy takes all of the code, also the hidden part
- [x] The check goes back to the copy sign by itself
- [x] Code that is three lines too long is simply shown
- [x] Everything in `docs/definition-of-done.md` holds, except what "Open" names

## Keyboard

- Left and Right on the tabs: the next way
- Tab: to the copy button, then into code that scrolls

## Open

- Colors exist for TypeScript, JavaScript, JSON, Bash and Python, as in the kit's Code Block. HTML and CSS are shown without.
