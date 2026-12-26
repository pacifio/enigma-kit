# Client Context

A client workspace with live numbers and a shared context timeline – switch clients, search, filter and add notes or files

| | |
| --- | --- |
| Family | [Sidebars and compositions](../../docs/engines/shell.md) |
| Order | 168 of 174, wave 5 |
| Size | L |
| Build at | `src/blocks/client-context.tsx` |
| Demo at | `src/gallery/demos/client-context.tsx` |
| Kernel | `formatAgo`, `useControllable`, `useGlide` |
| Compose from | `card`, `segmented-control`, `text-area`, `badge`, `avatar`, `combobox`, `stat-card` |
| Reference | `reference/affectui/references/items/client-context-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/client-context-clean` with a license |

## How to build it

A client's page: a few numbers, then everything known about them on one timeline of notes, files, reports and app data. An @name in a note links to a report. New entries appear on top and go to the backend in the background, with a retry on the entry if that fails.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Switching clients never shows the old one's numbers
- [ ] Search finds text inside notes
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- ⌘ / Enter: Adds the context you typed
- @: Suggests the client's reports – Enter or Tab inserts the first
- Esc: Closes the switcher, the filter and the mention suggestions
- Tab: Moves through the switcher, tabs, search, filter and composer – the focus ring is the accent color

## Needs these first

- [Combobox](../components/combobox.md)
- [Stat Card](../components/stat-card.md)

## Open

- **"3 new" while somebody reads.** Entries that arrive from outside go straight to the top and push the rest down.
- **Editing and deleting entries.** The spec doesn't name it. A note that wasn't saved can be discarded.
- **Saving lives in this page.** Notes on their way, and those that failed, are gone when the page is left. The app has to keep them if they must survive that.
- **Two reports with the same title** can't be told apart in a note: an @name leads to the first one.
