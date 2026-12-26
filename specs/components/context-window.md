# Context Window

What fills the model's context, as a field of cells – hover a part to light it up, remove files, and compact the conversation while its cells shimmer and clear

**Built in this kit** as a worked example. Read the file before building others in this family.

| | |
| --- | --- |
| Family | [Cell fields and strips](../../docs/engines/cells.md) |
| Order | 4 of 174, wave 1 |
| Size | M |
| Build at | `src/components/ui/context-window.tsx` |
| Demo at | `src/gallery/demos/context-window.tsx` |
| Kernel | `formatCount`, `formatPercent`, `useRoving`, `allot` |
| Compose from | `badge`, `button`, `popover` |
| Reference | `reference/affectui/references/items/context-window-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/context-window-clean` with a license |

## How to build it

A field of small cells, each worth the same number of tokens, filled part by part, over a list of the parts. Hand out cells with allot, so they always add up and every non-empty part gets at least one. Pointing at a part lights its cells and the reverse. Removing a file empties its cells; compacting shimmers them, then clears. From 80% the badge changes tone, from 95% it says how much is left.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] The number is primary, the cells are the picture of it
- [ ] Cells are one image to a screen reader, the list is the content
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Through the parts that can be opened, the Compact button, the items' remove buttons and the action
- Enter / Space: Opens or closes a part with items, presses Compact or removes an item
