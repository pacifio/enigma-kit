# Repo Map

A codebase as a treemap with coding agents working on it – every file a tile as large as its lines, each agent hopping from file to file and coloring what it edits

| | |
| --- | --- |
| Family | [Treemaps](../../docs/engines/treemap.md) |
| Order | 142 of 174, wave 4 |
| Size | L |
| Build at | `src/components/ui/repo-map.tsx` |
| Demo at | `src/gallery/demos/repo-map.tsx` |
| Kernel | `treemap`, `useSize`, `AgentMark`, `useGlide`, `formatCount` |
| Compose from | `tooltip`, `badge` |
| Reference | `reference/affectui/references/items/repo-map-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/repo-map-clean` with a license |

## How to build it

A codebase as tiles by lines of code, grouped by folder: a treemap of folders, then one inside each. Compute it once per file list; edits only change color, so nothing moves while agents work. An agent's mark sits in the tile it is in and glides to the next. Two agents in one file is worth a warning.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] 3,000 files draw in under 100ms
- [ ] Small files can be found through a search or list
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: The agents in the bar, then one stop for the map
- ← / → / ↑ / ↓: Walk the files, folder by folder – each shows its card
- Home / End: First or last file
- Enter / Space: On an agent: keeps its files clear and fades the rest
- Esc: Hides the file's card, or clears the agent you look at

## Open

- Hovering a tile shows the browser's own tooltip, and only when its name doesn't fit. The full card needs a click or Enter: `TileMap` has no slot for a card of its own.
- A file being read looks like any other, apart from the mark that stands still in it. There is no dashed edge for it, for the same reason.
- No fill from the bottom and no sheen while an agent writes: the mark twinkles, and that is the one thing that moves.
- Folder names on the map can't be clicked. In the narrow layout the folders are rows, and there they can.
- A list stops at 200 rows and points to the search.
