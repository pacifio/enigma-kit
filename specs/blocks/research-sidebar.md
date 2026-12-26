# Research Sidebar

The side menu of a research app – an open notebook with its pages in a tree, recent research, and the model with its sources at the foot – that folds into a rail of icons

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 163 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/research-sidebar.tsx` |
| Demo at | `src/gallery/demos/research-sidebar.tsx` |
| Kernel | `useControllable`, `useRoving` |
| Compose from | `tree-view`, `badge`, `switch`, `avatar`, `kbd`, `tooltip` |
| Reference | `reference/affectui/references/items/research-sidebar.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/research-sidebar` with a license |

## How to build it

SidebarFrame for research: an open notebook with its pages as a tree, recent work under it, the model and its sources at the foot. Reuse tree-view as it is. The model row opens model-picker upwards. Sources are a count with a few logos.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Deep trees indent without hiding names
- [ ] The foot stays reachable with 100 recent items
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the buttons and rows – folded, only what you can see
- Enter / Space: Opens a place, opens or closes the notebook, flips the switch

## Open

- No deep research switch of its own: Model Picker already has "Think longer", and two switches for one thing would contradict each other.
- At 264px a page nine levels down has about 90px for its name. The rest is in its title; making the menu wider shows it.
