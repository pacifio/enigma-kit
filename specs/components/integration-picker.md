# Integration Picker

Integrations page of a command menu – search, a list of services and the picked one with its connection on two tiles

| | |
| --- | --- |
| Family | [Inputs and forms](../../docs/engines/form.md) |
| Order | 150 of 174, wave 4 |
| Size | M |
| Build at | `src/components/ui/integration-picker.tsx` |
| Demo at | `src/gallery/demos/integration-picker.tsx` |
| Kernel | `useRoving`, `useControllable` |
| Compose from | `text-field`, `switch`, `badge`, `button`, `scroll-area` |
| Reference | `reference/affectui/references/items/integration-picker-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/integration-picker-clean` with a license |

## How to build it

A list of services left, the chosen one right with what connecting does. Say which data goes which way before the button. Connecting leaves the page for a sign-in, so keep the state and show the result on return. The list filters while you type and shows connected ones first.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The needed permissions are listed before connecting
- [ ] Coming back from a failed sign-in explains itself
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ↑ / ↓: Move through the list
- ↵: Switch the picked integration on or off
- Esc: Clear the search, then close
- ←: Back to the parent page when the search is empty
- ⌘ / /: Jump into the search from anywhere (Ctrl / on Windows)

## Open

- **⌘/ from anywhere.** A shortcut for the whole page belongs to the app. Inside the component `/` jumps into the search.
- **No switch.** Connecting leaves the page for a sign-in and can fail there, so it is a button. Enter in the list goes to that button and never connects by itself.
- **Permissions to choose from.** They are read, not picked one by one.
- **Hundreds of services** are all rendered; the search is the way through them.
- **In the narrow layout** the list may open scrolled to the chosen service, and the heading above the first group is then out of sight.
