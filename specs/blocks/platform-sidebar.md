# Platform Sidebar

The flat side menu of an AI platform – the app or its assistant on top, environments as gradient squares with how their last deploy stands, and the month's GPU hours as a ring

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 161 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/platform-sidebar.tsx` |
| Demo at | `src/gallery/demos/platform-sidebar.tsx` |
| Kernel | `useControllable`, `useGlide`, `formatPercent` |
| Compose from | `badge`, `avatar`, `segmented-control`, `tooltip` |
| Reference | `reference/affectui/references/items/platform-sidebar.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/platform-sidebar` with a license |

## How to build it

SidebarFrame for a platform: environments as the main list, each with how its last deploy stands, and the month's compute as a small ring. The two modes on top swap the whole list and remember where you were in each. The status of a deploy is a word next to the name.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Switching modes restores its own scroll and selection
- [ ] Production can't be mistaken for staging
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the head buttons, the view switch, the rows and the foot – folded, only what you can see
- ← / →: With the view switch focused, move between the app and its assistant
- Enter / Space: Opens the row that has focus
