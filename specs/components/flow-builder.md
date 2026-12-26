# Flow Builder

An automation drawn as a top-down flow you build in place – a + on every line adds a step, If / else forks into named paths, and a test run sends a light down the line

| | |
| --- | --- |
| Family | [Cards and wires](../../docs/engines/graph.md) |
| Order | 136 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/flow-builder.tsx` |
| Demo at | `src/gallery/demos/flow-builder.tsx` |
| Kernel | `layoutTree`, `useNodeBoxes`, `elbow`, `Wire`, `useRoving` |
| Compose from | `card`, `dropdown-menu`, `button`, `context-menu`, `dialog` |
| Reference | `reference/affectui/references/items/flow-builder-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/flow-builder-clean` with a license |

## How to build it

A top-down automation where every line has a + on it. Steps are a tree (a branch holds paths), so edit the tree and let layoutTree place it; free positioning is a different product. Inserting, moving and deleting are pure functions over that tree with undo on top. A test run lights the path it took and fades the paths it skipped.

## States to design

- `status`: idle, running, done, failed, skipped
- Plus the ones every component has: empty, loading, one item, far too many items, very long text

## Done when

- [ ] Undo covers insert, delete, move and rename
- [ ] The flow can be built without a pointer
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Through the steps and the + on each line
- ↑ / ↓ / Home / End: From step to step, in reading order – into the paths too
- Enter / Space: Select a step, or open the + menu
- ⌥ / ↑ / ↓: Move the step up or down in its path
- ⌫: Remove the step – the one before it gets the focus; an If / else hands its first path's steps back up
- ⌘ / Z: Undo the last change
- Esc: Close the menu, then clear the selection

## Open

- **Paths don't come back together.** A branch ends its list, and what stood after it goes on in its first path. A step both paths need has to be in each of them. Joining would make the tree a graph, and `layoutTree` couldn't place it.
- **What a step is set to.** The builder places, names and tests steps. Its inspector (which mailbox, which prompt) is the app's: `selected` and `onSelectedChange` are there for it. A new step comes with the template's words.
- **Conditions are one comparison** from a list of values. No "and", no free number. Two paths that both fit aren't noticed.
- **Dragging doesn't scroll** a flow that is longer than its room. "Move to …" does, with keys and buttons. A finger always scrolls, so on touch only the menu moves steps.
- **No zoom and no overview.** From about four paths on it scrolls sideways.
- **Undo lives in the component.** It goes when the component does, and when somebody else changes the flow.
