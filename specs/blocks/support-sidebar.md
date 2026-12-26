# Support Sidebar

The side menu of a support inbox shared with an AI agent – queues, views that fold open as a tree, channels as brand tiles, who's online, and replies against their SLA

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 164 of 174, wave 5 |
| Size | M |
| Build at | `src/blocks/support-sidebar.tsx` |
| Demo at | `src/gallery/demos/support-sidebar.tsx` |
| Kernel | `useControllable`, `useRoving`, `formatPercent` |
| Compose from | `tree-view`, `badge`, `avatar`, `tooltip` |
| Reference | `reference/affectui/references/items/support-sidebar.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/support-sidebar` with a license |

## How to build it

SidebarFrame for a shared inbox: queues with counts, saved views as a tree, channels, who is online, and how replies keep to their target. The bar at the foot has three parts with the numbers under it. Counts cap at 99+ and update without moving anything.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] "Late" replies link to the filtered queue
- [ ] Unread counts are part of each link's name
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves through the head, the rows, the group headings and the foot – a shut group and, folded, everything hidden is skipped
- Enter / Space: Opens a row, or folds a group open or shut

## Open

- The counts of saved views are read as a description, not as part of the name, because Tree View puts `meta` there. Queues and channels have them in the name.
- The bar shows shares, "Late" its count. A trend against yesterday is left out.
