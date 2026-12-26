# App Directory

Browse, search and connect integrations – categories, filters and app cards with a connect flow

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 167 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/app-directory.tsx` |
| Demo at | `src/gallery/demos/app-directory.tsx` |
| Kernel | `useControllable`, `useRoving` |
| Compose from | `text-field`, `card`, `badge`, `button`, `dialog`, `empty-state` |
| Reference | `reference/affectui/references/items/app-directory-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/app-directory-clean` with a license |

## How to build it

Browse and connect integrations. Search covers names and what an app is for. Filters live in the URL. Cards are equal in height with two lines of text. Connecting opens a dialog that lists the permissions first. A search without a hit offers to request the app.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Back from an app returns to the same scroll position
- [ ] Connected apps are easy to filter
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Move through search, filter, categories and the connect buttons
- Escape: Close the filter menu

## Open

- The block doesn't touch the address. `filters` and `open` are controlled, and `filtersToSearch` / `filtersFrom` translate them.
- The scroll position is kept as long as the block stays on the page. An app on a route of its own takes the block away, and then the router has to restore it.
- There is no menu for filters: with two choices (all, connected) a switch shows both. An "essential" mark isn't built either.
- What the app may do is drawn here a second time, because `integration-picker` doesn't export its two lists.
- With hundreds of apps the cards come in steps of `max`; they aren't windowed.
